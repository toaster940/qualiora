import express from 'express';
const app = express();
app.use(express.json());
app.get('/health', (_, res) => res.sendStatus(200));
app.post('/charges', (req, res) => {
  if (req.body.token === 'offline') return res.sendStatus(503);
  if (req.body.token === 'decline') return res.sendStatus(402);
  if (req.body.token !== 'approve' || !Number.isInteger(req.body.amount))
    return res.sendStatus(400);
  return res.json({ amount: req.body.amount, approved: true });
});
app.listen(4318, process.env.QA_HOST ?? '127.0.0.1');
