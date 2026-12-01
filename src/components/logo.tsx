import logoAsset from "@/assets/logo-institucional.png.asset.json";
import { cn } from "@/lib/utils";

type Props = {
  className?: string;
  /** Descrição acessível. Vazio quando a logo é apenas decorativa. */
  alt?: string;
};

/** Logotipo institucional servido pelo CDN. */
export function Logo({ className, alt = "Logotipo" }: Props) {
  return (
    <img
      src={logoAsset.url}
      alt={alt}
      className={cn("h-6 w-auto object-contain", className)}
      loading="eager"
      decoding="async"
    />
  );
}
