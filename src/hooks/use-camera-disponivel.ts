import { useEffect, useState } from "react";

/**
 * Indica se o aparelho provavelmente tem câmera e entrada por toque
 * (celular ou tablet, inclusive em paisagem). Retorna false no servidor.
 */
export function useCameraDisponivel(): boolean {
  const [disponivel, setDisponivel] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mql = window.matchMedia("(pointer: coarse)");
    const avaliar = () => {
      const toque = (navigator.maxTouchPoints ?? 0) > 0;
      setDisponivel(mql.matches && toque);
    };
    avaliar();
    mql.addEventListener("change", avaliar);
    return () => mql.removeEventListener("change", avaliar);
  }, []);

  return disponivel;
}
