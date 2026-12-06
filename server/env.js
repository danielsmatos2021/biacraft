// Lê as configurações do arquivo .env (na pasta do projeto), se existir. Importado antes de tudo no server.js.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

try { process.loadEnvFile(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.env')); } catch { /* sem .env */ }
