/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // `outputFileTracingRoot` se omite a propósito: en el deploy de Vercel
  // (Root Directory = frontend/) la plataforma fija la raíz de trazado
  // correcta por sí misma. Sobrescribirla con la subcarpeta hacía que el
  // lambda conservara el prefijo "/frontend/" (p. ej. /var/task/frontend/
  // middleware.js) y el middleware fallara al cargar como módulo ES.
};

export default nextConfig;
