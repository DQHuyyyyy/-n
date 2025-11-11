"use client"

import { useState, useRef, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import ChatMessage from "./chat-message"
import ProductCard from "./product-card"
import { Send } from "lucide-react"

interface Message {
  id: string
  type: "user" | "assistant"
  content: string
  products?: Product[]
  timestamp: Date
}

interface Product {
  id: string
  name: string
  category: string
  price: number
  image: string
  description: string
  rating: number
  link?: string
  color?: string
  sex?: string
  material?: string
  theme?: string
}

// Không cần SAMPLE_PRODUCTS khi không dùng sample/mock, nên xoá hẳn:
//
// (Toàn bộ block SAMPLE_PRODUCTS đã được loại bỏ.)

export default function ChatInterface() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "0",
      type: "assistant",
      content:
        "Xin chào! Tôi là nhân viên tư vấn thời trang của bạn. Hôm nay tôi có thể giúp bạn tìm kiếm những bộ trang phục hoàn hảo. Bạn đang tìm kiếm gì?",
      timestamp: new Date(),
    },
  ])
  const [input, setInput] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const [pagesByMessage, setPagesByMessage] = useState<Record<string, number>>({})

  type Filters = {
    color?: string
    priceMax?: number
    priceMin?: number
    sex?: string
    category?: string
    material?: string
    theme?: string
    ratingMin?: number
    ratingMax?: number
  }
  const [context, setContext] = useState<{ baseQuery: string | null; filters: Filters }>({
    baseQuery: null,
    filters: {},
  })

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
  }

  useEffect(() => {
    scrollToBottom()
  }, [messages])

  const fetchRecommendations = async (query: string, slots?: any, k: number = 300, n?: number): Promise<Product[]> => {
    try {
      const payload: any = slots ? { q: query, k, slots } : { q: query, k }
      if (typeof n === 'number') payload.n = n
      const res = await fetch('/api/search', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await res.json()
      const items = Array.isArray(data?.items) ? data.items : []
      const mapped: Product[] = items.map((it: any, i: number) => {
        const m = it?.meta ?? {}
        // Map theo schema meta_cols cung cấp: PriceNum, RatingNum, Sex, Category, Color, Material, Theme, Image, Link, Title
        const name = String(m.Name ?? m.Title ?? 'Sản phẩm')
        const descParts = [m.Sex, m.Color, m.Material, m.Theme].filter(Boolean)
        const description = descParts.length > 0 ? String(descParts.join(' • ')) : String(m.Link ?? '')
        return {
          id: String(m.id ?? m.product_id ?? m.Link ?? m.Title ?? i + 1),
          name,
          category: String(m.Category ?? 'Unknown'),
          price: Number(m.PriceNum ?? 0),
          image: String(m.Image ?? '/placeholder.jpg'),
          description,
          rating: Number(m.RatingNum ?? 4.5),
          link: m.Link ? String(m.Link) : undefined,
          color: m.Color ? String(m.Color) : undefined,
          sex: m.Sex ? String(m.Sex) : undefined,
          material: m.Material ? String(m.Material) : undefined,
          theme: m.Theme ? String(m.Theme) : undefined,
        }
      })
      return mapped
    } catch {
      return []
    }
  }

  function parseConstraints(text: string): { base?: string; filters: Filters; newCategory?: string } {
    const t = text.toLowerCase()
    const filters: Filters = {}

    // color: simple color word extraction (black, white, red, blue, green, brown, grey, gray, yellow, pink, purple)
    const colorMatch = t.match(/\b(black|white|red|blue|green|brown|grey|gray|yellow|pink|purple|beige|navy)\b/)
    if (colorMatch) filters.color = colorMatch[1]

    // price under/over
    const under = t.match(/under\s*\$?(\d+(?:\.\d+)?)/) || t.match(/less than\s*\$?(\d+(?:\.\d+)?)/)
    if (under) filters.priceMax = Number(under[1])
    const over = t.match(/over\s*\$?(\d+(?:\.\d+)?)/) || t.match(/more than\s*\$?(\d+(?:\.\d+)?)/)
    if (over) filters.priceMin = Number(over[1])
    // price between X and Y, or X to Y, or about X to Y
    const between = t.match(/(?:between|from|about)\s*\$?(\d+(?:\.\d+)?)\s*(?:to|and|-)\s*\$?(\d+(?:\.\d+)?)/)
    if (between) {
      const a = Number(between[1]); const b = Number(between[2])
      filters.priceMin = Math.min(a, b)
      filters.priceMax = Math.max(a, b)
    }

    // rating over/at least
    const ratingOver = t.match(/rating\s*(?:over|>=?|at least)\s*(\d+(?:\.\d+)?)/) || t.match(/\b(\d+(?:\.\d+)?)\+\s*stars?\b/)
    if (ratingOver) filters.ratingMin = Number(ratingOver[1])
    const ratingBetween = t.match(/rating\s*(?:between|from)\s*(\d+(?:\.\d+)?)\s*(?:to|and|-)\s*(\d+(?:\.\d+)?)/)
    if (ratingBetween) {
      const a = Number(ratingBetween[1]); const b = Number(ratingBetween[2])
      filters.ratingMin = Math.min(a, b)
      filters.ratingMax = Math.max(a, b)
    }

    // sex / audience
    if (/(for )?(men|male|boys)\b/.test(t)) filters.sex = 'men'
    if (/(for )?(women|female|girls)\b/.test(t)) filters.sex = 'women'

    // Category: không hard-code list, để embedding search tự tìm từ dataset
    // Chỉ detect new topic dựa vào keyword "I want", "Show me", "Find", "Search" + có từ khóa product type
    const newTopicKeywords = /\b(I want|show me|find|search|look for|I need|get me)\b/i.test(text)
    const hasProductKeywords = /\b(for men|for women|for|men|women|male|female)\b/i.test(text) || 
                               /\b(under \$|over \$|price|color|material|rating)\b/i.test(text)
    const newCategory = (newTopicKeywords && hasProductKeywords) ? 'new_topic' : undefined

    // material terms
    const materialMatch = t.match(/\b(cotton|leather|wool|denim|polyester|silk|linen|nylon)\b/)
    if (materialMatch) filters.material = materialMatch[1]
    // theme terms
    const themeMatch = t.match(/\b(party|casual|formal|sport|wedding|office)\b/)
    if (themeMatch) filters.theme = themeMatch[1]

    // If the text seems like a brand new topic, treat as base
    const base = newTopicKeywords ? text : undefined
    return { base, filters, newCategory }
  }

  function applyClientFilters(items: Product[], filters: Filters): Product[] {
    return items.filter((p) => {
      if (filters.category) {
        const cat = filters.category.toLowerCase()
        const combined = `${p.category} ${p.name} ${p.description}`.toLowerCase()
        if (!combined.includes(cat)) return false
      }
      if (filters.color) {
        const color = filters.color.toLowerCase()
        const combined = `${p.color ?? ''} ${p.description} ${p.name}`.toLowerCase()
        if (!combined.includes(color)) return false
      }
      if (typeof filters.priceMax === 'number' && p.price > filters.priceMax) return false
      if (typeof filters.priceMin === 'number' && p.price < filters.priceMin) return false
      if (typeof filters.ratingMin === 'number' && p.rating < filters.ratingMin) return false
      if (typeof filters.ratingMax === 'number' && p.rating > filters.ratingMax) return false
      if (filters.sex) {
        const sx = (p.sex || p.description || '').toLowerCase()
        if (!sx.includes(filters.sex.toLowerCase())) return false
      }
      if (filters.material) {
        const m = filters.material.toLowerCase()
        const combined = `${p.material ?? ''} ${p.description} ${p.name}`.toLowerCase()
        if (!combined.includes(m)) return false
      }
      if (filters.theme) {
        const th = filters.theme.toLowerCase()
        const combined = `${p.theme ?? ''} ${p.description} ${p.name}`.toLowerCase()
        if (!combined.includes(th)) return false
      }
      return true
    })
  }

  const generateAssistantResponse = (userMessage: string, products: Product[]): string => {
    const responses = [
      `Tuyệt vời! Tôi đã tìm thấy ${products.length} sản phẩm phù hợp với yêu cầu của bạn. Những mục này sẽ hoàn hảo cho phong cách của bạn. Bạn có muốn biết thêm chi tiết về bất kỳ sản phẩm nào không?`,
      `Hoàn hảo! Dựa trên sở thích của bạn, tôi đề xuất những sản phẩm này. Chúng đều là những lựa chọn hàng đầu của chúng tôi. Bạn thích cái nào nhất?`,
      `Tôi có một số gợi ý tuyệt vời cho bạn! Những sản phẩm này kết hợp phong cách và chất lượng hoàn hảo. Hãy xem và cho tôi biết ý kiến của bạn!`,
      `Tuyệt vời! Tôi tìm thấy những mục này cho bạn. Chúng đều là những lựa chọn phổ biến và được đánh giá cao. Bạn muốn thêm bất kỳ cái nào vào giỏ hàng không?`,
    ]
    return responses[Math.floor(Math.random() * responses.length)]
  }

  const handleSendMessage = async () => {
    if (!input.trim()) return

    const userMessage: Message = {
      id: Date.now().toString(),
      type: "user",
      content: input,
      timestamp: new Date(),
    }

    setMessages((prev) => [...prev, userMessage])
    setInput("")
    setIsLoading(true)

    // Parse constraints and update context
    const parsed = parseConstraints(input)
    // Detect new topic: dựa vào keyword "I want", "Show me", etc. (không hard-code category)
    const shouldResetContext = parsed.newCategory === 'new_topic'
    
    const nextContext: { baseQuery: string | null; filters: Filters } = shouldResetContext
      ? { baseQuery: input, filters: parsed.filters }
      : {
          baseQuery: context.baseQuery ?? null,
          filters: { ...context.filters, ...parsed.filters },
        }
    if (!shouldResetContext) {
      if (parsed.base) {
        nextContext.baseQuery = input
      } else if (!nextContext.baseQuery) {
        nextContext.baseQuery = input
      }
    }
    setContext(nextContext)

    // Compose effective query for embedding search
    const constraintPhraseParts: string[] = []
    if (nextContext.filters.category) constraintPhraseParts.push(`category ${nextContext.filters.category}`)
    if (nextContext.filters.color) constraintPhraseParts.push(`color ${nextContext.filters.color}`)
    if (typeof nextContext.filters.priceMax === 'number') constraintPhraseParts.push(`price under ${nextContext.filters.priceMax}`)
    if (typeof nextContext.filters.priceMin === 'number') constraintPhraseParts.push(`price over ${nextContext.filters.priceMin}`)
    if (nextContext.filters.sex) constraintPhraseParts.push(`for ${nextContext.filters.sex}`)
    const constraintPhrase = constraintPhraseParts.join(', ')
    const effectiveQuery = [nextContext.baseQuery, constraintPhrase].filter(Boolean).join(' ; ')

    // Build slots from context for server-side re-rank/filter
    const slots = {
      category: nextContext.filters.category || undefined,
      sex: nextContext.filters.sex || undefined,
      color: nextContext.filters.color ? [nextContext.filters.color] : undefined,
      material: nextContext.filters.material ? [nextContext.filters.material] : undefined,
      theme: nextContext.filters.theme ? [nextContext.filters.theme] : undefined,
      price: (typeof nextContext.filters.priceMin === 'number' || typeof nextContext.filters.priceMax === 'number')
        ? { min: nextContext.filters.priceMin, max: nextContext.filters.priceMax }
        : undefined,
      rating: (typeof nextContext.filters.ratingMin === 'number' || typeof nextContext.filters.ratingMax === 'number')
        ? { min: nextContext.filters.ratingMin, max: nextContext.filters.ratingMax }
        : undefined,
    }

    // Adaptive N: càng nhiều ràng buộc càng ít kết quả để đọc dễ hơn
    const numFilters = [
      nextContext.filters.category ? 1 : 0,
      nextContext.filters.sex ? 1 : 0,
      nextContext.filters.color ? 1 : 0,
      typeof nextContext.filters.priceMax === 'number' || typeof nextContext.filters.priceMin === 'number' ? 1 : 0,
      nextContext.filters.material ? 1 : 0,
      nextContext.filters.theme ? 1 : 0,
      typeof nextContext.filters.ratingMin === 'number' || typeof nextContext.filters.ratingMax === 'number' ? 1 : 0,
    ].reduce((a, b) => a + b, 0)

    let n: number | undefined = 6
    if (numFilters <= 1) n = 36
    if (numFilters === 0) n = 48
    if (numFilters >= 3) n = 6
    // Scale top-K for ANN smaller for precision-first (cap lower)
    const k = typeof n === 'number' ? Math.max(100, Math.min(300, n * 12)) : 200

    const productsRaw = await fetchRecommendations(effectiveQuery, slots, k, n)
    const products = applyClientFilters(productsRaw, nextContext.filters)
      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        type: "assistant",
        content: generateAssistantResponse(input, products),
        products: products.length > 0 ? products : undefined,
        timestamp: new Date(),
      }
      setMessages((prev) => [...prev, assistantMessage])
      setIsLoading(false)
  }

  return (
    <div className="flex h-full flex-col bg-gradient-to-br from-background via-background to-muted">
      {/* Header */}
      <div className="border-b border-border bg-card/50 backdrop-blur-sm">
        <div className="mx-auto max-w-4xl px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-primary to-accent">
              <span className="text-sm font-bold text-primary-foreground">👗</span>
            </div>
            <div>
              <h1 className="text-lg font-semibold text-foreground">Fashion Advisor</h1>
              <p className="text-xs text-muted-foreground">Tư vấn thời trang cá nhân</p>
            </div>
          </div>
        </div>
      </div>

      {/* Messages Container */}
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-4xl space-y-4 px-4 py-6">
          {messages.map((message) => (
            <div key={message.id}>
              <ChatMessage message={message} />
              {message.products && message.products.length > 0 && (
                <div className="mt-4">
                  {(() => {
                    const perPage = 9
                    const current = pagesByMessage[message.id] ?? 1
                    const totalPages = Math.max(1, Math.ceil(message.products!.length / perPage))
                    const safePage = Math.min(Math.max(current, 1), totalPages)
                    const start = (safePage - 1) * perPage
                    const end = start + perPage
                    const pageItems = message.products!.slice(start, end)

                    const goTo = (p: number) => setPagesByMessage((prev) => ({ ...prev, [message.id]: p }))
                    const prev = () => goTo(Math.max(1, safePage - 1))
                    const next = () => goTo(Math.min(totalPages, safePage + 1))

                    return (
                      <>
                        <div className="mb-3 flex items-center justify-between">
                          <span className="text-xs text-muted-foreground">{`Hiển thị ${start + 1}-${Math.min(end, message.products!.length)} trong ${message.products!.length}`}</span>
                          <div className="flex items-center gap-2">
                            <Button size="sm" variant="outline" onClick={prev} disabled={safePage === 1}>
                              Trang trước
                            </Button>
                            <span className="text-xs">{safePage} / {totalPages}</span>
                            <Button size="sm" variant="outline" onClick={next} disabled={safePage === totalPages}>
                              Trang sau
                            </Button>
                          </div>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                          {pageItems.map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                        </div>
                      </>
                    )
                  })()}
                </div>
              )}
            </div>
          ))}
          {isLoading && (
            <div className="flex justify-start">
              <div className="flex gap-2 rounded-2xl bg-card px-4 py-3">
                <div className="h-2 w-2 animate-bounce rounded-full bg-primary" />
                <div className="animation-delay-200 h-2 w-2 animate-bounce rounded-full bg-primary" />
                <div className="animation-delay-400 h-2 w-2 animate-bounce rounded-full bg-primary" />
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Input Area */}
      <div className="border-t border-border bg-card/50 backdrop-blur-sm">
        <div className="mx-auto max-w-4xl px-4 py-4">
          <div className="flex gap-2">
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyPress={(e) => e.key === "Enter" && handleSendMessage()}
              placeholder="Bạn đang tìm kiếm gì? (ví dụ: áo trắng, quần jean, giày...)"
              className="flex-1 rounded-full border-border bg-background/50 text-foreground placeholder:text-muted-foreground focus:bg-background"
              disabled={isLoading}
            />
            <Button
              onClick={handleSendMessage}
              disabled={isLoading || !input.trim()}
              className="rounded-full bg-gradient-to-r from-primary to-accent hover:from-primary/90 hover:to-accent/90"
              size="icon"
            >
              <Send className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
