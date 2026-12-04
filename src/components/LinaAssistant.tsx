"use client";

import React, { useEffect, useState } from "react";
import { HelpCircle, ShieldCheck } from "lucide-react";

export type LinaPose =
  | "ola"
  | "explicando"
  | "pensando"
  | "alerta"
  | "comparando"
  | "prancheta"
  | "rosto";

interface LinaAssistantProps {
  pose: LinaPose;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

const POSE_LABELS: Record<LinaPose, string> = {
  ola: "Olá",
  explicando: "Explicando",
  pensando: "Analisando",
  alerta: "Atenção",
  comparando: "Comparando A/B",
  prancheta: "Conferência",
  rosto: "Concluído",
};

/**
 * Assistente Lina (regras oficiais Hacklab):
 * - Explica e ensina em linguagem simples, nunca recomenda onde investir.
 * - Nunca inventa regra: quando ha conflito ou duvida juridica, encaminha para revisao humana.
 * - Coloque os PNGs oficiais baixados de hacklabglina.com/#lina em /public/lina/<pose>.png.
 */
export function LinaAssistant({
  pose,
  title,
  message,
  actionLabel,
  onAction,
}: LinaAssistantProps) {
  const [imgError, setImgError] = useState(false);

  const poses: LinaPose[] = ["ola", "explicando", "pensando", "alerta", "comparando", "prancheta", "rosto"];

  useEffect(() => {
    poses.forEach((name) => {
      const image = new Image();
      image.src = `/lina/${name}.png`;
    });
  }, []);

  useEffect(() => setImgError(false), [pose]);

  return (
    <aside
      aria-label="Assistente Lina"
      className={`lina-card rounded-2xl bg-slatecard/85 backdrop-blur-md border border-white/10 p-6 text-white shadow-sm transition-all duration-300 ${pose === "alerta" ? "lina-alert" : ""}`}
    >
      <div className="flex items-center justify-between mb-4">
        <span className="text-sm font-semibold tracking-wide text-white/90">
          Lina · Assistente
        </span>
        <span className={`lina-status rounded-full px-2.5 py-1 text-xs text-white/75 ${pose === "alerta" ? "bg-red-500/30" : pose === "rosto" ? "bg-emerald-500/30" : "bg-white/10"}`}>
          {POSE_LABELS[pose]}
        </span>
      </div>

      <div className="flex items-start gap-4">
        <div className="shrink-0 w-20 h-20 rounded-2xl bg-[#1E1F21] border border-white/10 flex items-center justify-center overflow-hidden">
          {!imgError ? (
            <img
              src={`/lina/${pose}.png`}
              alt={`Lina ${POSE_LABELS[pose]}`}
              key={pose}
              className="lina-pose w-full h-full object-contain p-1 transition-transform duration-300 hover:scale-105"
              onError={() => setImgError(true)}
            />
          ) : (
            <div className="flex flex-col items-center justify-center text-center p-2">
              <div className="w-10 h-10 rounded-full bg-[#0E5A63] border-2 border-ember flex items-center justify-center text-sm font-bold">
                L
              </div>
              <span className="text-[10px] text-white/60 mt-1">PNG /lina</span>
            </div>
          )}
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-base font-semibold text-white mb-1">{title}</p>
          <p className="text-sm leading-relaxed text-white/80">{message}</p>
        </div>
      </div>

      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 w-full rounded-xl border border-white/20 bg-white/5 px-4 py-3 text-sm font-medium text-white hover:bg-white/10 transition-colors flex items-center justify-center gap-2"
        >
          <HelpCircle className="w-4 h-4 text-ember" />
          {actionLabel}
        </button>
      )}

      <div className="mt-4 pt-3 border-t border-white/10 flex items-center gap-2 text-xs text-white/55">
        <ShieldCheck className="w-4 h-4 shrink-0 text-white/50" />
        <span>
          Orientação didática fictícia. Não substitui parecer jurídico nem recomenda investimentos.
        </span>
      </div>
    </aside>
  );
}
