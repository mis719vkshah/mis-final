import './globals.css';

export const metadata = {
  title: 'OrgMIS - Task Management',
  description: 'Internal Management Information System',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
