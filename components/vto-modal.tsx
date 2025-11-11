"use client"

import { useState } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"

interface VTOModalProps {
  product: {
    id: string
    name: string
    category: string
    image: string
    price: number
  }
  isOpen: boolean
  onClose: () => void
}

export default function VTOModal({ product, isOpen, onClose }: VTOModalProps) {
  const [selectedSkinTone, setSelectedSkinTone] = useState<string>("medium")

  const skinTones = [
    { id: "light", label: "Sáng", color: "bg-amber-100" },
    { id: "medium", label: "Trung bình", color: "bg-amber-400" },
    { id: "dark", label: "Tối", color: "bg-amber-700" },
  ]

  const getModelColor = (skinTone: string) => {
    const colorMap: { [key: string]: string } = {
      light: "#F5D5B8",
      medium: "#D4A574",
      dark: "#8B6239",
    }
    return colorMap[skinTone] || colorMap.medium
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl border-border bg-card">
        <DialogHeader>
          <DialogTitle className="text-foreground">Thử đồ trực tiếp - {product.name}</DialogTitle>
        </DialogHeader>

        <div className="space-y-6">
          {/* VTO Preview */}
          <div className="flex flex-col items-center justify-center rounded-lg bg-muted/50 p-8">
            <svg
              width="300"
              height="400"
              viewBox="0 0 300 400"
              className="drop-shadow-lg"
              style={{ backgroundColor: "#f9f7f4" }}
            >
              {/* Head */}
              <circle cx="150" cy="60" r="30" fill={getModelColor(selectedSkinTone)} />

              {/* Neck */}
              <rect x="140" y="88" width="20" height="15" fill={getModelColor(selectedSkinTone)} />

              {/* Body - Product overlay */}
              <image href={product.image} x="90" y="105" width="120" height="180" />

              {/* Arms */}
              <rect x="50" y="110" width="35" height="120" rx="18" fill={getModelColor(selectedSkinTone)} />
              <rect x="215" y="110" width="35" height="120" rx="18" fill={getModelColor(selectedSkinTone)} />

              {/* Legs */}
              <rect x="120" y="285" width="25" height="90" rx="12" fill={getModelColor(selectedSkinTone)} />
              <rect x="155" y="285" width="25" height="90" rx="12" fill={getModelColor(selectedSkinTone)} />

              {/* Shoes */}
              <ellipse cx="132" cy="375" rx="18" ry="12" fill="#1a1a1a" />
              <ellipse cx="168" cy="375" rx="18" ry="12" fill="#1a1a1a" />
            </svg>
          </div>

          {/* Skin Tone Selector */}
          <div>
            <label className="mb-3 block text-sm font-semibold text-foreground">Chọn màu da:</label>
            <div className="flex gap-3">
              {skinTones.map((tone) => (
                <button
                  key={tone.id}
                  onClick={() => setSelectedSkinTone(tone.id)}
                  className={`flex items-center gap-2 rounded-lg px-4 py-2 transition-all ${
                    selectedSkinTone === tone.id ? "ring-2 ring-primary ring-offset-2 ring-offset-card" : ""
                  }`}
                >
                  <div className={`h-6 w-6 rounded-full ${tone.color}`} />
                  <span className="text-sm text-foreground">{tone.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Product Info */}
          <div className="rounded-lg bg-muted/30 p-4">
            <div className="space-y-2">
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">Danh mục:</span>
                <span className="font-medium text-foreground">{product.category}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">Giá:</span>
                <span className="font-bold text-primary">${product.price}</span>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex gap-2">
            <Button onClick={onClose} variant="outline" className="flex-1 bg-transparent">
              Đóng
            </Button>
            <Button className="flex-1 bg-gradient-to-r from-primary to-accent hover:from-primary/90 hover:to-accent/90">
              Thêm vào giỏ hàng
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
