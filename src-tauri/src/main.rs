// Aplicativo Windows do LouvorPro (Fase 20, decisão D29).
// Sem janela de console no Windows em release; toda a lógica mora
// no front-end (mesmo código da web) e em lib.rs só a casca nativa.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    louvorpro_lib::run()
}
