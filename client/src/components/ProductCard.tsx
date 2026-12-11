import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";
import { getProductUrl, type StoreProduct } from "@/lib/store";

interface ProductCardProps {
  product: StoreProduct;
  index?: number;
}

export function ProductCard({ product, index = 0 }: ProductCardProps) {
  const { t } = useLanguage();
  const productUrl = getProductUrl(product);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      whileInView={{ opacity: 1, scale: 1 }}
      viewport={{ once: true }}
      transition={{ delay: index * 0.1 }}
    >
      <Card className="overflow-hidden hover:shadow-xl transition-all duration-300 group">
        <div className="relative overflow-hidden">
          <img
            src={product.full_cover}
            alt={product.name}
            className="w-full h-64 object-cover transition-transform duration-500 group-hover:scale-110"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
        </div>
        <div className="p-6">
          <h3 className="font-bold text-lg mb-2 line-clamp-2">{product.name}</h3>
          <div className="flex items-center justify-between mb-4">
            <span className="text-2xl font-black text-primary">{product.price} Kz</span>
            {product.qty_in_stock > 0 && (
              <span className="text-sm text-green-600 font-semibold">{t("Em stock", "In stock")}</span>
            )}
          </div>
          <Button
            className="w-full bg-primary hover:bg-primary/90"
            onClick={() => window.open(productUrl, "_blank", "noopener,noreferrer")}
          >
            {t("Ver na Loja", "View in Store")}
          </Button>
        </div>
      </Card>
    </motion.div>
  );
}
