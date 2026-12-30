import { serve } from './ear.js';
onmessage = serve(m => postMessage(m));
