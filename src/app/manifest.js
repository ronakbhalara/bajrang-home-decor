// The name and logo used when the site is added to a phone's home screen.
export default function manifest() {
  return {
    name: "Bajarang Home Decore",
    short_name: "Bajarang",
    id: "/",
    start_url: "/",
    // Not "standalone": without the browser's buttons an iPhone has no way back
    // from an opened PDF.
    display: "minimal-ui",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      // Android cuts this one to a circle, so its logo has more room around it.
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
