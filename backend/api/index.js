// Vercel serverless entry: the same Express app as src/server.js, without app.listen().
// backend/vercel.json sends every path here; Express still sees the original URL.
import { app } from '../src/app.js';

export default app;
