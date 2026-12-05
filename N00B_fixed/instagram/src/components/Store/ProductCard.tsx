import React from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { StoreProduct } from '../../types';
import { formatPrice } from './formatPrice';
import { LOW_STOCK_AT, hasVariants, totalStock } from './variants';
import { ProductMediaCarousel } from './ProductMediaCarousel';

interface ProductCardProps {
  product: StoreProduct;
  // may edit / delete (shop managers)
  canManage: boolean;
  onOpen: (product: StoreProduct) => void;
  onAddToCart: (product: StoreProduct) => void;
  onEdit: (product: StoreProduct) => void;
  onDelete: (product: StoreProduct) => void;
}

// One product on the shelf, as a shopping-results row: the picture on the left; the name (two lines), the choices it comes in,
// a big price, whether it is in stock, and a yellow "Add to cart" button on the right. Colours come from shop.css (dark and Light).
export const ProductCard: React.FC<ProductCardProps> = ({ product, canManage, onOpen, onAddToCart, onEdit, onDelete }) => {
  const soldOut = !product.inStock;
  const units = totalStock(product);
  const needsChoice = hasVariants(product);
  const price = formatPrice(product.price);
  const cur = price.match(/^\D*/)?.[0] || '';
  const amount = price.slice(cur.length);
  const choices = product.options.map((o) => `${o.values.length} ${o.name.toLowerCase()}${o.values.length === 1 ? '' : 's'}`).join(' · ');

  return (
    <div className="shp-card relative" data-testid="shop-card">
      <button type="button" onClick={() => onOpen(product)} className="shp-media cursor-pointer" aria-label={`Open ${product.title}`}>
        <ProductMediaCarousel media={product.media} />
        {soldOut && <span className="shp-media-veil" />}
      </button>

      <div className="shp-info min-w-0">
        <button type="button" onClick={() => onOpen(product)} className="shp-title cursor-pointer text-left">
          {product.title}
        </button>
        {choices && <span className="shp-choices block truncate">{choices}</span>}
        <span className="shp-price" aria-label={price}>
          <span className="shp-cur">{cur}</span>
          <span className="shp-amt">{amount}</span>
        </span>
        {soldOut ? (
          <span className="shp-stock shp-stock-out">Currently unavailable</span>
        ) : units !== null && units <= LOW_STOCK_AT ? (
          <span className="shp-stock shp-stock-low">Only {units} left in stock</span>
        ) : (
          <span className="shp-stock shp-stock-in">In stock</span>
        )}
        <button
          type="button"
          onClick={() => (needsChoice ? onOpen(product) : onAddToCart(product))}
          disabled={soldOut}
          className="shp-add cursor-pointer disabled:cursor-not-allowed"
        >
          {soldOut ? 'Out of stock' : needsChoice ? 'See options' : 'Add to cart'}
        </button>
      </div>

      {canManage && (
        <div className="absolute top-3 left-2 flex gap-1.5">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onEdit(product); }}
            className="p-1.5 rounded-full bg-black/70 hover:bg-noob/80 cursor-pointer"
            aria-label="Edit product"
            title="Edit product"
          >
            <Pencil className="w-3.5 h-3.5 text-white" />
          </button>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onDelete(product); }}
            className="p-1.5 rounded-full bg-black/70 hover:bg-red-500/80 cursor-pointer"
            aria-label="Delete product"
            title="Delete product"
          >
            <Trash2 className="w-3.5 h-3.5 text-white" />
          </button>
        </div>
      )}
    </div>
  );
};
