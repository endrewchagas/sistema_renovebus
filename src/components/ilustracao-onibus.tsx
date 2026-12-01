/** Ilustração flat de ônibus rodoviário, em dois tons da identidade JCA. */
export function IlustracaoOnibus({ className }: { className?: string }) {
  const corpo = "#FFFFFF";
  const detalhe = "#2E6C6E";
  const farol = "#EF5B5B";

  return (
    <svg
      viewBox="0 0 340 150"
      role="img"
      aria-labelledby="titulo-onibus-rodoviario"
      className={className}
      xmlns="http://www.w3.org/2000/svg"
    >
      <title id="titulo-onibus-rodoviario">Ônibus rodoviário</title>
      {/* rodas do lado oposto, recuadas e parcialmente cobertas */}
      <circle cx="86" cy="116" r="15" fill={detalhe} opacity="0.4" />
      <circle cx="242" cy="116" r="15" fill={detalhe} opacity="0.4" />
      {/* silhueta do corpo, mais alta e com frente inclinada */}
      <path
        d="M64 22 H300 A20 20 0 0 1 320 42 V96 A14 14 0 0 1 306 110
           H40 A14 14 0 0 1 26 96 V62 A40 40 0 0 1 64 22 Z"
        fill={corpo}
      />
      {/* para-brisa dianteiro, acompanhando a inclinação da frente */}
      <path d="M66 36 H96 V74 H34 V64 A32 32 0 0 1 66 36 Z" fill={detalhe} />
      {/* faixa panorâmica de janelas do salão */}
      <rect x="112" y="36" width="196" height="38" rx="10" fill={detalhe} />
      {/* bagageiro: faixa fina abaixo das janelas */}
      <rect x="112" y="84" width="196" height="6" rx="3" fill={detalhe} opacity="0.25" />
      {/* farol */}
      <rect x="28" y="82" width="16" height="10" rx="4" fill={farol} />
      {/* rodas principais, maiores */}
      <circle cx="108" cy="112" r="20" fill={detalhe} />
      <circle cx="264" cy="112" r="20" fill={detalhe} />
    </svg>
  );
}
