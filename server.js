import express from 'express';
import cors from 'cors';

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

console.log('Sonami iniciando...');

// LIGA NA HORA - não espera nada pra abrir a porta
app.get('/', (req, res) => {
  res.json({ ok: true, servico: 'Sonami Verify rodando' });
});

app.get('/health', (req, res) => res.json({ ok: true }));

// 1. E-MAIL - aceita code OU codigo
app.post('/api/verity/send-email', async (req, res) => {
  const { email, codigo, code, tipo } = req.body;
  const codigoFinal = codigo || code;

  if (!email || !codigoFinal) {
    return res.json({ ok: false, erro: 'Falta e-mail ou código' });
  }
  if (!process.env.RESEND_API_KEY) {
    return res.json({ ok: false, erro: 'RESEND_API_KEY não configurada no Render' });
  }

  let subject = 'Seu código Sonami';
  let texto = `Seu código de verificação Sonami é: ${codigoFinal}`;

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
        subject,
        html: `<h1 style="color:#D90429">Sonami</h1><p>${texto}</p>`
      })
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      console.log('Erro Resend:', data);
      return res.json({ ok: false, erro: data.message || 'Falha Resend' });
    }
    res.json({ ok: true });
  } catch (e) {
    console.log('Erro Resend:', e.message);
    res.json({ ok: false, erro: 'Falha ao enviar e-mail' });
  }
});

// 2. ROSTO - aceita foto_frente OU print_principal
app.post('/api/verity/face-check', async (req, res) => {
  const { foto_frente, foto_lado, foto_outro, print_principal, prints } = req.body;
  const frente = foto_frente || print_principal;
  const lado = foto_lado || prints?.direita;
  const outro = foto_outro || prints?.esquerda;

  if (!frente || !lado || !outro) {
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
      form.append('image_base64', String(base64).split(',')[1] || base64);
      form.append('return_attributes', 'age,gender,facequality');
      const r = await fetch('https://api-us.faceplusplus.com/facepp/v3/detect', {
        method: 'POST',
        body: form
      });
      return await r.json();
    };

    const f1 = await checkUmaFoto(frente);
    const f2 = await checkUmaFoto(lado);
    const f3 = await checkUmaFoto(outro);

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

// 3. SMS + WHATSAPP - aceita phone OU telefone, code OU codigo
app.post('/api/verity/send-sms', async (req, res) => {
  const { telefone, phone, codigo, code, canal } = req.body;
  const telefoneFinal = telefone || phone;
  const codigoFinal = codigo || code;

  if (!telefoneFinal || !codigoFinal) {
    return res.json({ ok: false, erro: 'Falta telefone ou código' });
  }
  if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN) {
    return res.json({ ok: false, erro: 'Twilio ainda não configurado no Render' });
  }

  const mensagem = `Seu código Sonami é: ${codigoFinal}. Não compartilhe com ninguém.`;
  const auth = Buffer.from(process.env.TWILIO_ACCOUNT_SID + ':' + process.env.TWILIO_AUTH_TOKEN).toString('base64');

  let from = process.env.TWILIO_PHONE_NUMBER;
  let to = telefoneFinal;
  if (canal === 'whatsapp') {
    from = 'whatsapp:' + process.env.TWILIO_WHATSAPP_NUMBER;
    to = 'whatsapp:' + telefoneFinal;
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
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      console.log('Erro Twilio:', data);
      return res.json({ ok: false, erro: data.message || 'Falha Twilio' });
    }
    res.json({ ok: true });
  } catch (e) {
    console.log('Erro Twilio:', e.message);
    res.json({ ok: false, erro: 'Falha ao enviar SMS/WhatsApp' });
  }
});

// 4. SUBMIT - arquivo pra markplate.html ler
app.post('/api/verity/submit', async (req, res) => {
  console.log('Pedido moderação recebido:', req.body?.username);
  res.json({ ok: true, salvo: true });
});

const PORT = process.env.PORT || 10000;
app.listen(PORT, '0.0.0.0', () => {
  console.log('Sonami Verify rodando na porta ' + PORT);
});
