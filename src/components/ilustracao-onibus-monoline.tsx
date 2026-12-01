/** Ônibus em estilo monoline: contorno branco fino sobre o painel navy. */
export function IlustracaoOnibusMonoline({ className }: { className?: string }) {
  const linha = "#FFFFFF";
  const coral = "#EE5C5C";

  return (
    <svg
      viewBox="0 0 440 190"
      role="img"
      aria-labelledby="titulo-onibus-monoline"
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      stroke={linha}
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <title id="titulo-onibus-monoline">Ônibus rodoviário</title>
      {/* corpo */}
      <path d="M46 34 H396 A22 22 0 0 1 418 56 V120 A14 14 0 0 1 404 134 H36 A14 14 0 0 1 22 120 V70 A36 36 0 0 1 58 34 Z" />
      {/* faixa contínua de janelas */}
      <rect x="44" y="52" width="352" height="42" rx="8" />
      {/* divisórias das janelas */}
      {[100, 156, 212, 268, 324].map((x) => (
        <line key={x} x1={x} y1="52" x2={x} y2="94" />
      ))}
      {/* linha lateral */}
      <line x1="30" y1="110" x2="410" y2="110" />
      {/* lanterna coral */}
      <rect x="24" y="98" width="18" height="10" rx="4" stroke={coral} />
      {/* rodas vazadas com aro interno */}
      <circle cx="120" cy="134" r="22" />
      <circle cx="120" cy="134" r="10" />
      <circle cx="318" cy="134" r="22" />
      <circle cx="318" cy="134" r="10" />
    </svg>
  );
}
