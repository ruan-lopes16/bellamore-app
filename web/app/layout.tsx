import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import './globals.css';
import './estudio.css';
import './menu-lateral.css';
import './inicio.css';
import './agenda.css';
import './comanda.css';
import './pecas.css';
import './clientes.css';
import './vendas.css';
import './estoque.css';
import './financeiro.css';
import './comissoes.css';
import './relatorios.css';
import './catalogo.css';
import './equipe.css';
import './configuracoes.css';
import './notificacoes.css';
import './entrada.css';
import './observacoes.css';
import './assistente.css';
import { Movimento } from '@/components/Movimento';
import { Providers } from './providers';
import { PRIVACY_NOFLASH_SCRIPT } from '@/lib/privacy';
import { MENU_NOFLASH_SCRIPT } from '@/lib/menu-lateral';
import { APARELHO_NOFLASH_SCRIPT, TOPO_NOFLASH_SCRIPT } from '@/lib/aparelho';

/** Fonte única do sistema (redesign Fichário, 2026-12-07): títulos, rótulos e números. */
const ui = localFont({
  src: './fonts/schibsted-grotesk.woff2',
  variable: '--font-ui',
  weight: '400 900',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Bellamore',
  description: 'Gestão de salões e estúdios de estética',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable:       true,
    // Não usar 'black-translucent': no iOS 26 ele desfoca o alto do app instalado. O iPhone guarda
    // este valor ao instalar: quem já tem o app precisa remover e adicionar de novo à Tela de Início.
    statusBarStyle: 'default',
    title:         'Bellamore',
  },
};

/**
 * maximumScale + userScalable desligam o pinch-zoom. O iOS ignora os dois no
 * Safari em aba normal (decisao de acessibilidade da Apple desde o iOS 10), mas
 * respeita no PWA instalado na tela de inicio — que e como o app e usado. Quem
 * de fato resolve o zoom de foco em todos os contextos e a regra de 16px em
 * globals.css; isto aqui e reforco.
 */
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  // Cor da barra de status; a faixa .bm-barra-status (globals.css) tem a mesma cor.
  themeColor: '#2C1750',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${ui.variable} h-full`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PRIVACY_NOFLASH_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: MENU_NOFLASH_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: APARELHO_NOFLASH_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: TOPO_NOFLASH_SCRIPT }} />
      </head>
      <body className="min-h-full">
        <div aria-hidden className="bm-barra-status" />
        <Movimento />
        <Providers>{children}</Providers>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
