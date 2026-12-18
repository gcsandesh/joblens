import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'JobLens',
  description: 'Paste a job post, get structured data, an honest fit score and a tracker. With a public eval scorecard.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="top">
          <a href="/" className="brand">JobLens</a>
          <nav>
            <a href="/">Parse</a>
            <a href="/evals">Evals</a>
          </nav>
        </header>
        <main>{children}</main>
        <footer>
          Runs on the Gemini free tier: Google may use what you paste or upload to improve its products. Do not paste private text. CVs are read once and never stored here.
        </footer>
      </body>
    </html>
  );
}
