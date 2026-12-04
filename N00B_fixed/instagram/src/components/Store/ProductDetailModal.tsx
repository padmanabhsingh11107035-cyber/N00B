import React, { useEffect, useState } from 'react';
import { X, ArrowLeft, ChevronLeft, ChevronRight, ShoppingCart, Pencil } from 'lucide-react';
import { StoreProduct } from '../../types';
import { formatPrice } from './formatPrice';
import { defaultSelection, hasVariants, isBuyable, optionHasStock, stockLabel, variantKeyFor } from './variants';
import { nextIndex } from './carousel';

interface ProductDetailModalProps {
  product: StoreProduct;
  onClose: () => void;
  // variantKey is set when the product comes in versions (colour / size / model ...)
  onAddToCart: (productId: string, variantKey?: string | null) => void;
  // shown only to people who may manage the shop
  onEdit?: (product: StoreProduct) => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({ product, onClose, onAddToCart, onEdit }) => {
  const [slide, setSlide] = useState(0);
  const [selected, setSelected] = useState<Record<string, string>>(() => defaultSelection(product));
  const media = product.media;
  const versions = hasVariants(product);
  const variantKey = versions ? variantKeyFor(product.options, selected) : null;
  const buyable = isBuyable(product, variantKey);
  const stock = stockLabel(product, variantKey);

  // The pictures keep turning by themselves and loop (after the last one, the first again). A video is left to play, and pressing
  // an arrow starts the wait again.
  useEffect(() => {
    if (media.length < 2 || media[slide]?.type === 'video') return;
    const timer = window.setTimeout(() => setSlide((s) => nextIndex(s, media.length)), 3200);
    return () => window.clearTimeout(timer);
  }, [slide, media]);

  // Esc goes back to the shop, like the arrow
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[105] bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-lg max-h-[94vh] overflow-y-auto bg-zinc-950 border border-zinc-800 rounded-3xl shadow-2xl">
        <div className="relative w-full aspect-square bg-zinc-900">
          {media[slide]?.type === 'video' ? (
            <video src={media[slide].url} className="w-full h-full object-cover" controls autoPlay muted loop />
          ) : (
            <img src={media[slide]?.url} alt="" className="w-full h-full object-cover" />
          )}
          {/* Back to the shop */}
          <button
            onClick={onClose}
            className="absolute top-3 left-3 p-2 rounded-full bg-black/60 hover:bg-black/80 cursor-pointer"
            aria-label="Back to the shop"
            title="Back"
          >
            <ArrowLeft className="w-5 h-5 text-white" />
          </button>
          <div className="absolute top-3 right-3 flex items-center gap-2">
            {onEdit && (
              <button
                onClick={() => onEdit(product)}
                className="p-2 rounded-full bg-black/60 hover:bg-black/80 cursor-pointer"
                aria-label="Edit product"
                title="Edit product"
              >
                <Pencil className="w-4 h-4 text-noob" />
              </button>
            )}
            <button onClick={onClose} className="p-2 rounded-full bg-black/60 hover:bg-black/80 cursor-pointer" aria-label="Close">
              <X className="w-4 h-4 text-white" />
            </button>
          </div>
          {media.length > 1 && (
            <>
              <button
                onClick={() => setSlide((s) => (s === 0 ? media.length - 1 : s - 1))}
                className="absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/50 hover:bg-black/75 cursor-pointer"
                aria-label="Previous"
              >
                <ChevronLeft className="w-4 h-4 text-white" />
              </button>
              <button
                onClick={() => setSlide((s) => (s === media.length - 1 ? 0 : s + 1))}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/50 hover:bg-black/75 cursor-pointer"
                aria-label="Next"
              >
                <ChevronRight className="w-4 h-4 text-white" />
              </button>
              <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1">
                {media.map((_, i) => (
                  <div key={i} className={`w-1.5 h-1.5 rounded-full ${i === slide ? 'bg-white' : 'bg-white/40'}`} />
                ))}
              </div>
            </>
          )}
        </div>

        <div className="shp-pd p-5 space-y-3">
          <h2 className="shp-pd-title">{product.title}</h2>
          {(() => {
            const price = formatPrice(product.price);
            const cur = price.match(/^\D*/)?.[0] || '';
            return (
              <span className="shp-price" aria-label={price}>
                <span className="shp-cur">{cur}</span>
                <span className="shp-amt">{price.slice(cur.length)}</span>
              </span>
            );
          })()}
          <span className={`shp-stock block ${stock.tone === 'ok' ? 'shp-stock-in' : stock.tone === 'low' ? 'shp-stock-low' : 'shp-stock-out'}`}>{stock.text}</span>
          {product.description.trim() && product.description.trim() !== product.title.trim() && (
            <p className="shp-pd-desc whitespace-pre-wrap">{product.description}</p>
          )}

          {/* Versions: colour, size, model ... */}
          {versions && product.options.map((o) => (
            <div key={o.name} className="space-y-1.5">
              <span className="shp-pd-label">
                {o.name}: <b>{selected[o.name]}</b>
              </span>
              <div className="flex flex-wrap gap-2">
                {o.values.map((value) => {
                  const active = selected[o.name] === value;
                  const available = optionHasStock(product, selected, o.name, value);
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setSelected((prev) => ({ ...prev, [o.name]: value }))}
                      aria-pressed={active}
                      className={`shp-opt cursor-pointer ${active ? 'is-on' : ''} ${available ? '' : 'opacity-50 line-through'}`}
                      title={available ? undefined : 'Sold out in this combination'}
                    >
                      {value}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <button
            onClick={() => onAddToCart(product.id, variantKey)}
            disabled={!buyable}
            className="w-full py-3 bg-gradient-to-r from-noob to-noob-strong text-black text-sm font-semibold rounded-2xl cursor-pointer hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            <ShoppingCart className="w-4 h-4" /> {buyable ? 'Add to cart' : 'Out of stock'}
          </button>
        </div>
      </div>
    </div>
  );
};
