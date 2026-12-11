import { useMemo, useState } from 'react';
import { Search, ShoppingBag } from 'lucide-react';
import type { Dish } from '../../shared/types';
import { formatXaf } from '../format';
import { DishMedia } from './DishMedia';

interface MenuPageProps {
  categories: string[];
  dishes: Dish[];
  cartCount: number;
  justAddedId: string | null;
  onAddToCart: (dish: Dish) => void;
  onGoToCheckout: () => void;
}

export function MenuPage({
  categories,
  dishes,
  cartCount,
  justAddedId,
  onAddToCart,
  onGoToCheckout,
}: MenuPageProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('Toutes');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredDishes = useMemo(() => {
    return dishes.filter((d) => {
      if (selectedCategory !== 'Toutes' && d.category !== selectedCategory) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          d.name.toLowerCase().includes(q) ||
          d.description.toLowerCase().includes(q) ||
          d.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [dishes, selectedCategory, searchQuery]);

  const orderedCategoriesToRender = useMemo(() => {
    if (selectedCategory !== 'Toutes') {
      return [selectedCategory];
    }
    const known = categories.filter((c) => filteredDishes.some((d) => d.category === c));
    const extras = Array.from(
      new Set(filteredDishes.map((d) => d.category).filter((c) => !categories.includes(c)))
    );
    return [...known, ...extras];
  }, [categories, filteredDishes, selectedCategory]);

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#E5DEC9] pb-5">
        <div className="space-y-1.5">
          <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#163829]">
            La Carte du Jardin
          </h1>
          <p className="text-sm text-[#5A665E] max-w-2xl">
            Tous les prix sont en FCFA (XAF). Les disponibilités reflètent le dernier état enregistré
            et sont revérifiées avant confirmation de commande.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full lg:w-auto">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#5A665E] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un plat..."
              aria-label="Rechercher un plat"
              className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-lg border border-[#D7D0C0] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#163829]"
            />
          </div>
          {cartCount > 0 && (
            <button
              type="button"
              onClick={onGoToCheckout}
              className="min-h-[44px] px-4 py-2 rounded-lg bg-[#163829] hover:bg-[#1E4A36] text-[#FAF7F2] text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Voir ma commande ({cartCount})</span>
            </button>
          )}
        </div>
      </div>

      {/* Category Filter Bar */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2" role="tablist" aria-label="Catégories du menu">
        {['Toutes', ...categories].map((cat) => (
          <button
            key={cat}
            type="button"
            role="tab"
            aria-selected={selectedCategory === cat}
            onClick={() => setSelectedCategory(cat)}
            className={`min-h-[44px] px-4 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors border ${
              selectedCategory === cat
                ? 'bg-[#163829] text-[#FAF7F2] border-[#163829]'
                : 'bg-white text-[#1A241E] border-[#E5DEC9] hover:border-[#163829]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {filteredDishes.length === 0 ? (
        <div className="bg-white p-10 rounded-xl border border-[#E5DEC9] text-center text-sm text-[#5A665E]">
          Aucun plat ne correspond à votre sélection.
        </div>
      ) : (
        <div className="space-y-10">
          {orderedCategoriesToRender.map((categoryName) => {
            const categoryDishes = filteredDishes.filter((d) => d.category === categoryName);
            if (categoryDishes.length === 0) return null;
            return (
              <div key={categoryName} className="space-y-4">
                <div className="flex items-baseline justify-between border-b border-[#E5DEC9] pb-2">
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#163829]">
                    {categoryName}
                  </h2>
                  <span className="text-xs text-[#5A665E] font-mono tabular-nums">
                    {categoryDishes.length} plat(s)
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {categoryDishes.map((dish) => (
                    <article
                      key={dish.id}
                      className="group bg-white rounded-xl border border-[#E5DEC9] overflow-hidden flex flex-col justify-between"
                    >
                      <div>
                        <DishMedia dish={dish} className="aspect-[4/3]" />
                        <div className="p-5 space-y-2">
                          <div className="flex items-center justify-between gap-2 text-xs text-[#5A665E]">
                            <span>
                              {dish.category} · {dish.prepMinutes} min
                            </span>
                            <span
                              className={
                                dish.available
                                  ? 'text-[#163829] font-medium'
                                  : 'text-[#8C2B25] font-medium'
                              }
                            >
                              {dish.available
                                ? dish.stockQuantity !== null
                                  ? `${dish.stockQuantity} dispo`
                                  : 'Disponible'
                                : 'Indisponible'}
                            </span>
                          </div>
                          <h3 className="font-display text-2xl font-semibold text-[#163829]">
                            {dish.name}
                          </h3>
                          <p className="text-sm text-[#4B5750] leading-relaxed">
                            {dish.description}
                          </p>
                        </div>
                      </div>

                      <div className="px-5 pb-5 pt-3 border-t border-[#F0EAE0] flex items-center justify-between gap-3">
                        <span className="font-mono text-base font-bold text-[#163829] tabular-nums">
                          {formatXaf(dish.priceXaf)}
                        </span>
                        <button
                          type="button"
                          disabled={!dish.available}
                          onClick={() => onAddToCart(dish)}
                          className="min-h-[44px] px-4 py-2 rounded-lg bg-[#163829] hover:bg-[#1E4A36] disabled:bg-[#C6C2B8] disabled:cursor-not-allowed text-[#FAF7F2] text-xs font-semibold whitespace-nowrap transition-colors"
                        >
                          {!dish.available
                            ? 'Indisponible'
                            : justAddedId === dish.id
                              ? 'Ajouté au panier'
                              : 'Ajouter au panier'}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
