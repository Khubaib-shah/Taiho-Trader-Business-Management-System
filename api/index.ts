import express from 'express';
import { apiRouter } from '../src/server/api.js';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '5mb' }));
app.use('/api', apiRouter);
app.use('/', apiRouter);

export default app;
