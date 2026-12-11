import { useState } from 'react';
import { Utensils } from 'lucide-react';
import type { Dish } from '../../shared/types';
import { resolveAssetUrl } from '../format';

interface DishMediaProps {
  dish: Dish;
  className?: string;
}

export function DishMedia({ dish, className = 'aspect-[4/3]' }: DishMediaProps) {
  const [failed, setFailed] = useState(false);
  const resolvedUrl = resolveAssetUrl(dish.imageUrl);

  if (resolvedUrl && !failed) {
    return (
      <div className={`relative overflow-hidden bg-[#ECE6DA] ${className}`}>
        <img
          src={resolvedUrl}
          alt={dish.name}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
        {!dish.available && (
          <div className="absolute inset-0 bg-[#14281E]/55 flex items-center justify-center">
            <span className="px-3 py-1.5 bg-[#FAF7F2] text-[#1A241E] text-xs font-semibold tracking-wide">
              Indisponible
            </span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden bg-[#183829] text-[#FAF7F2] flex flex-col justify-between p-5 border-b border-[#254E3B] ${className}`}
    >
      <div className="flex items-center justify-between text-[11px] tracking-wide text-[#D4B46A]">
        <span>{dish.category}</span>
        <Utensils className="w-4 h-4 opacity-80" aria-hidden="true" />
      </div>

      <div className="my-auto py-3">
        <p className="font-display text-xl leading-snug text-[#FAF7F2] line-clamp-2">
          {dish.name}
        </p>
      </div>

      <div className="flex items-center justify-between text-xs text-[#C6D2CA]">
        <span>Cuisine du Jardin</span>
        {!dish.available && <span className="text-[#E6B8AF] font-medium">Indisponible</span>}
      </div>
    </div>
  );
}
