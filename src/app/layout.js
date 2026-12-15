import { Baloo_Bhai_2 } from "next/font/google";
import { AuthProvider } from "@/context/AuthContext";
import { Toaster } from "react-hot-toast";
import "./globals.css";

const balooBhai = Baloo_Bhai_2({
  variable: "--font-baloo-bhai",
  subsets: ["gujarati", "latin"],
});

export const metadata = {
  title: "Estimate & Quotation Management",
  description: "Professional estimate management for Bajrang Home Decor",
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      className={`${balooBhai.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <AuthProvider>{children}</AuthProvider>
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 4000,
            style: {
              borderRadius: "6px",
              background: "#ffffff",
              color: "#1d1a55",
              fontWeight: 600,
            },
            success: {
              iconTheme: {
                primary: "#0c5675",
                secondary: "#ffffff",
              },
            },
            error: {
              iconTheme: {
                primary: "#bf3617",
                secondary: "#ffffff",
              },
            },
          }}
        />
      </body>
    </html>
  );
}
