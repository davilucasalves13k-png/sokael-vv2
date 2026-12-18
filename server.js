import express from 'express';
import cors from 'cors';

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

console.log('Sonami iniciando...');

app.get('/', (req, res) => {
  res.json({ ok: true, servico: 'Sonami Verify rodando' });
});

// 1. E-MAIL - Resend via fetch, sem SDK pesado
app.post('/api/verity/send-email', async (req, res) => {
  const { email, codigo, tipo } = req.body;

  if (!process.env.RESEND_API_KEY) {
    return res.json({ ok: false, erro: 'RESEND_API_KEY não configurada no Render' });
  }

  let subject = 'Seu código Sonami';
  let texto = `Seu código de verificação Sonami é: ${codigo}`;

  if (tipo === 'aprovado') {
    subject = 'Você foi aprovado na Sonami';
    texto = 'Parabéns! Você ganhou o selo verde no Sokael.';
  }
  if (tipo === 'reprovado') {
    subject = 'Verificação Sonami';
    texto = 'Seu pedido foi reprovado pela moderação.';
  }
  if (tipo === 'travado') {
    subject = 'Verificação bloqueada por 2 horas';
    texto = 'Você errou 2 vezes. Volte em 2 horas.';
  }

  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + process.env.RESEND_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: 'Sonami <onboarding@resend.dev>',
        to: [email],
        subject: subject,
        html: `<h1 style="color:#D90429">Sonami</h1><p>${texto}</p>`
      })
    });
    const data = await r.json();
    if (!r.ok) {
      console.log('Erro Resend:', data);
      return res.json({ ok: false, erro: 'Falha Resend' });
    }
    res.json({ ok: true });
  } catch (e) {
    console.log('Erro Resend:', e.message);
    res.json({ ok: false, erro: 'Falha ao enviar e-mail' });
  }
});

// 2. ROSTO - Face++
app.post('/api/verity/face-check', async (req, res) => {
  const { foto_frente, foto_lado, foto_outro } = req.body;

  if (!foto_frente || !foto_lado || !foto_outro) {
    return res.json({ humano: false, motivo: 'Faltam fotos' });
  }
  if (!process.env.FACEPP_API_KEY || !process.env.FACEPP_API_SECRET) {
    return res.json({ humano: false, motivo: 'Face++ não configurado no Render' });
  }

  try {
    const checkUmaFoto = async (base64) => {
      const form = new URLSearchParams();
      form.append('api_key', process.env.FACEPP_API_KEY);
      form.append('api_secret', process.env.FACEPP_API_SECRET);
      form.append('image_base64', base64.split(',')[1] || base64);
      form.append('return_attributes', 'age,gender,facequality');

      const r = await fetch('https://api-us.faceplusplus.com/facepp/v3/detect', {
        method: 'POST',
        body: form
      });
      return await r.json();
    };

    const f1 = await checkUmaFoto(foto_frente);
    const f2 = await checkUmaFoto(foto_lado);
    const f3 = await checkUmaFoto(foto_outro);

    if (!f1.faces?.length || !f2.faces?.length || !f3.faces?.length) {
      return res.json({ humano: false, motivo: 'Rosto não encontrado em uma das fotos' });
    }

    const idade = f1.faces[0].attributes.age.value;
    const qualidade = f1.faces[0].attributes.facequality.value;

    if (qualidade < 50) {
      return res.json({ humano: false, motivo: 'Foto com baixa qualidade, possível foto de tela' });
    }

    res.json({
      humano: true,
      idade_estimada: idade,
      possivel_menor: idade < 18,
      face_token: f1.faces[0].face_token
    });
  } catch (e) {
    console.log('Erro Face++:', e.message);
    res.json({ humano: false, motivo: 'Erro na verificação de rosto' });
  }
});

// 3. SMS + WHATSAPP - Twilio via fetch, sem SDK pesado
app.post('/api/verity/send-sms', async (req, res) => {
  const { telefone, codigo, canal } = req.body;

  if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN) {
    return res.json({ ok: false, erro: 'Twilio ainda não configurado no Render, servidor segue rodando' });
  }

  const mensagem = `Seu código Sonami é: ${codigo}. Não compartilhe com ninguém.`;
  const auth = Buffer.from(process.env.TWILIO_ACCOUNT_SID + ':' + process.env.TWILIO_AUTH_TOKEN).toString('base64');

  let from = process.env.TWILIO_PHONE_NUMBER;
  let to = telefone;

  if (canal === 'whatsapp') {
    from = 'whatsapp:' + process.env.TWILIO_WHATSAPP_NUMBER;
    to = 'whatsapp:' + telefone;
  }

  try {
    const form = new URLSearchParams();
    form.append('From', from);
    form.append('To', to);
    form.append('Body', mensagem);

    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Messages.json`, {
      method: 'POST',
      headers: {
        'Authorization': 'Basic ' + auth,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: form
    });
    const data = await r.json();
    if (!r.ok) {
      console.log('Erro Twilio:', data);
      return res.json({ ok: false, erro: 'Falha Twilio' });
    }
    res.json({ ok: true });
  } catch (e) {
    console.log('Erro Twilio:', e.message);
    res.json({ ok: false, erro: 'Falha ao enviar SMS/WhatsApp' });
  }
});

const PORT = process.env.PORT || 10000;
app.listen(PORT, () => {
  console.log('Sonami Verify rodando na porta ' + PORT);
});
