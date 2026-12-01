import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import path from 'node:path';
const root=path.resolve(import.meta.dirname);
export default defineConfig({define:{'import.meta.env.VITE_APPS_SCRIPT':'"true"'},plugins:[react(),tailwind()],resolve:{alias:[
 {find:'@tanstack/react-start',replacement:path.join(root,'src/integrations/apps-script/start.ts')},
 {find:'@/integrations/supabase/client',replacement:path.join(root,'src/integrations/apps-script/client.ts')},
 {find:'@/lib/admin-users.functions',replacement:path.join(root,'src/integrations/apps-script/admin.ts')},
 {find:'@/lib/veiculos-import.functions',replacement:path.join(root,'src/integrations/apps-script/import.ts')},
 {find:'@/lib/limpeza-demo.functions',replacement:path.join(root,'src/integrations/apps-script/cleanup.ts')},
 {find:/.*\/routes\/auth(?:\.tsx)?$/,replacement:path.join(root,'src/integrations/apps-script/auth.tsx')},
 {find:'@',replacement:path.join(root,'src')},
 ]},build:{outDir:'dist-apps-script',target:'es2020',assetsInlineLimit:1000000,cssCodeSplit:false,rollupOptions:{input:path.join(root,'app.html'),output:{inlineDynamicImports:true}}}});
