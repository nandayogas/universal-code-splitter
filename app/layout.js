import './globals.css';

export const metadata = {
  title: 'Universal Code Splitter Studio',
  description: 'Pisahkan kode menjadi proyek terstruktur, periksa, pratinjau, dan unduh ZIP.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
