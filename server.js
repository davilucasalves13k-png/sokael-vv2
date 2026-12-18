import express from 'express';
import cors from 'cors';
import { Resend } from 'resend';

const app = express();
app.use(cors());
app.use(express.json());

const resend = new Resend(process.env.RESEND_API_KEY);

app.post('/api/verity/send-email', async (req, res) => {
  // código do Resend que te mandei
});

app.post('/api/verity/face-check', async (req, res) => {
  // depois a API de rosto
});

app.post('/api/verity/send-sms', async (req, res) => {
  // depois a API de SMS
});

app.listen(3000, () => console.log('cod:32<>8'));
