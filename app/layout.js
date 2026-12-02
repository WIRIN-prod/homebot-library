import '@xterm/xterm/css/xterm.css';
import './globals.css';
import './terminal.css';
import './chat.css';

export const metadata = {
  title: 'Homebot Library',
  description: 'A quiet, fast reader for your local files.',
  icons: { icon: '/icon.svg' },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  interactiveWidget: 'resizes-content', // the phone keyboard shrinks the page, so the key bar stays above it
  themeColor: '#f5f6f8',
};

export default function RootLayout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
