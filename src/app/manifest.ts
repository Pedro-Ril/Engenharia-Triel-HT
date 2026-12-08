import type { MetadataRoute } from "next";

/*
 * Manifesto do app: permite "Adicionar à tela inicial" no celular com o
 * ícone do portal, abrindo em tela cheia (sem a barra do navegador).
 * Servido em /manifest.webmanifest (liberado no proxy, que é buscado sem
 * cookie). Ícones gerados a partir do selo "HT" do menu (public/icones).
 *
 * Instalar "de verdade" (Chrome oferecendo o app, notificações) exige
 * HTTPS; enquanto o portal for HTTP, o atalho na tela inicial já usa o
 * nome e o ícone daqui.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Portal Grupo Triel-HT",
    short_name: "Portal Triel",
    description: "Portal interno Grupo Triel-HT",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f6f7f9",
    theme_color: "#b71c1c",
    lang: "pt-BR",
    icons: [
      { src: "/icones/icone-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icones/icone-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icones/icone-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
