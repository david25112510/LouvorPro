"use client";

/**
 * Compatibilidade: o editor do setlist simples virou o editor do plano
 * do culto na Fase 6 (components/setlist/ServicePlanEditor.tsx). Este
 * módulo só reexporta para imports antigos não quebrarem.
 */
export { ServicePlanEditor } from "./ServicePlanEditor";
