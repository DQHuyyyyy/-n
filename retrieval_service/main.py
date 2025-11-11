import os
import pickle
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import faiss  # type: ignore
import numpy as np
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from sentence_transformers import SentenceTransformer


class PriceRange(BaseModel):
    min: Optional[float] = None
    max: Optional[float] = None


class RatingRange(BaseModel):
    min: Optional[float] = None
    max: Optional[float] = None


class Slots(BaseModel):
    category: Optional[str] = None
    sex: Optional[str] = None
    color: Optional[List[str]] = None
    material: Optional[List[str]] = None
    theme: Optional[List[str]] = None
    price: Optional[PriceRange] = None
    rating: Optional[RatingRange] = None


class SearchRequest(BaseModel):
    q: Optional[str] = None
    k: int | None = 5
    n: int | None = None
    slots: Optional[Slots] = None


class SearchResponseItem(BaseModel):
    score: float
    meta: Dict[str, Any]


class SearchResponse(BaseModel):
    items: List[SearchResponseItem]


def _project_root() -> Path:
    return Path(__file__).resolve().parents[1]


def _index_dir() -> Path:
    # E:\CURSOR\code\index_retrival
    return _project_root() / "index_retrival"


def _read_model_id() -> str:
    txt_path = _index_dir() / "emb_model.txt"
    if not txt_path.exists():
        raise FileNotFoundError(f"Missing emb_model.txt at {txt_path}")
    return txt_path.read_text(encoding="utf-8").strip()


def _load_metadata() -> List[Dict[str, Any]]:
    meta_path = _index_dir() / "meta.pkl"
    if not meta_path.exists():
        raise FileNotFoundError(f"Missing meta.pkl at {meta_path}")
    with open(meta_path, "rb") as f:
        meta = pickle.load(f)
    if not isinstance(meta, list):
        raise ValueError("meta.pkl must contain a list of metadata objects")
    return meta  # type: ignore[return-value]


def _load_faiss_index() -> faiss.Index:
    idx_path = _index_dir() / "products.faiss"
    if not idx_path.exists():
        raise FileNotFoundError(f"Missing products.faiss at {idx_path}")
    return faiss.read_index(str(idx_path))


def _normalize(v: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(v, axis=1, keepdims=True) + 1e-12
    return v / norms


app = FastAPI(title="Retrieval Service", version="0.1.0")


# Lazy globals
_model: SentenceTransformer | None = None
_index: faiss.Index | None = None
_meta: List[Dict[str, Any]] | None = None


@app.on_event("startup")
def _startup() -> None:
    global _model, _index, _meta
    model_id = _read_model_id()
    _model = SentenceTransformer(model_id)
    _index = _load_faiss_index()
    _meta = _load_metadata()


@app.post("/search", response_model=SearchResponse)
def search(req: SearchRequest) -> SearchResponse:
    if _model is None or _index is None or _meta is None:
        raise HTTPException(status_code=503, detail="service not ready")

    # If slots provided → ANN top-K (default 200), then hard-filter → top-N
    if req.slots is not None:
        k = int(req.k or 200)
        n = int(req.n or 12)

        def norm(s: Any) -> str:
            return (str(s).strip().lower()) if s is not None else ""

        def split_multi(s: Any) -> List[str]:
            if s is None:
                return []
            import re as _re
            parts = _re.split(r"[|,;/]+", str(s))
            return [p.strip().lower() for p in parts if p and p.strip()]

        def contains_all(need_list: List[str], field_value: Any) -> bool:
            if not need_list:
                return True
            pool = " ".join(split_multi(field_value))
            return all(n in pool for n in need_list)

        def slots_to_query(sl: Slots) -> str:
            parts: List[str] = []
            if sl.category:
                parts.append(str(sl.category))
            if sl.sex:
                parts.append(str(sl.sex))
            if sl.color:
                parts += [str(x) for x in sl.color]
            if sl.material:
                parts += [str(x) for x in sl.material]
            if sl.theme:
                parts += [str(x) for x in sl.theme]
            q = " ".join([p for p in parts if p])
            model_id = _read_model_id().lower()
            return f"query: {q}" if "e5" in model_id else q

        # ANN search
        query_text = slots_to_query(req.slots)
        emb = _model.encode([query_text], normalize_embeddings=True)
        if emb.ndim == 1:
            emb = emb.reshape(1, -1)
        emb = emb.astype("float32")
        D, I = _index.search(emb, k)
        cand_indices = I[0].tolist()
        cand_dists = D[0].tolist()

        # Hard filter with optional relaxation
        want_sex = norm(req.slots.sex)
        want_cat = norm(req.slots.category)
        want_colors = [norm(x) for x in (req.slots.color or [])]
        want_mats = [norm(x) for x in (req.slots.material or [])]
        want_themes = [norm(x) for x in (req.slots.theme or [])]
        pmin = req.slots.price.min if req.slots.price else None
        pmax = req.slots.price.max if req.slots.price else None
        rmin = req.slots.rating.min if req.slots.rating else None
        rmax = req.slots.rating.max if req.slots.rating else None

        num_filters = 0
        num_filters += 1 if want_cat else 0
        num_filters += 1 if want_sex else 0
        num_filters += 1 if want_colors else 0
        num_filters += 1 if want_mats else 0
        num_filters += 1 if want_themes else 0
        num_filters += 1 if (pmin is not None or pmax is not None) else 0
        num_filters += 1 if (rmin is not None or rmax is not None) else 0
        # Precision-first: if we have a category or enough constraints, do not relax
        strict_mode = bool(want_cat) or num_filters >= 2

        def pass_filters(idx: int, colors: List[str], mats: List[str], themes: List[str]) -> bool:
            m = _meta[idx]
            sex_ok = True
            if want_sex:
                sex = norm(m.get("Sex"))
                sex_ok = (sex == want_sex) or (want_sex in ("men", "women") and sex == "unisex")

            cat_ok = True
            if want_cat:
                cat_val = norm(m.get("Category"))
                cat_ok = (cat_val == want_cat) or (want_cat in cat_val) or (cat_val in want_cat)

            color_ok = contains_all(colors, m.get("Color"))
            mat_ok = contains_all(mats, m.get("Material"))
            theme_ok = contains_all(themes, m.get("Theme"))

            price = m.get("PriceNum"); rating = m.get("RatingNum")
            price_ok = True if price is None else ((pmin is None or price >= pmin) and (pmax is None or price <= pmax))
            rating_ok = True if rating is None else ((rmin is None or rating >= rmin) and (rmax is None or rating <= rmax))
            return sex_ok and cat_ok and color_ok and mat_ok and theme_ok and price_ok and rating_ok

        def relax_and_filter(indices: List[int]) -> Tuple[List[int], str]:
            kept = [i for i in indices if pass_filters(i, want_colors, want_mats, want_themes)]
            if kept:
                return kept, "strict"
            kept = [i for i in indices if pass_filters(i, want_colors, want_mats, [])]
            if kept:
                return kept, "no_theme"
            kept = [i for i in indices if pass_filters(i, want_colors, [], [])]
            if kept:
                return kept, "no_theme_material"
            kept = [i for i in indices if pass_filters(i, [], [], [])]
            if kept:
                return kept, "no_theme_material_color"
            return [i for i in indices if pass_filters(i, [], [], [])], "numeric_only"

        if strict_mode:
            kept = [i for i in cand_indices if pass_filters(i, want_colors, want_mats, want_themes)]
        else:
            kept, _mode = relax_and_filter(cand_indices)
        topN = kept[:n]
        # Keep original ANN order; map to items
        items: List[SearchResponseItem] = []
        for idx in topN:
            # distance lookup
            try:
                rank = cand_indices.index(idx)
                dist = float(cand_dists[rank])
            except ValueError:
                dist = 0.0
            items.append(SearchResponseItem(score=dist, meta=_meta[idx]))
        return SearchResponse(items=items)

    # Fallback: pure text q
    if not req.q:
        raise HTTPException(status_code=400, detail="q is required when no slots provided")
    k = req.k or 5

    # e5 family expects "query: " prefix for query embeddings
    query_text = f"query: {req.q}".strip()
    emb = _model.encode([query_text], normalize_embeddings=True)
    if emb.ndim == 1:
        emb = emb.reshape(1, -1)
    emb = emb.astype("float32")

    # If index built with L2/cosine, using normalized vectors makes cosine ~ L2
    D, I = _index.search(emb, k)
    distances = D[0].tolist()
    indices = I[0].tolist()

    items: List[SearchResponseItem] = []
    for rank, (idx, dist) in enumerate(zip(indices, distances)):
        if idx < 0 or idx >= len(_meta):
            continue
        meta_obj = _meta[idx]
        score = float(dist)
        items.append(SearchResponseItem(score=score, meta=meta_obj))

    return SearchResponse(items=items)


if __name__ == "__main__":
    import uvicorn

    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "8000"))
    uvicorn.run("retrieval_service.main:app", host=host, port=port, reload=False)


