// Supabase Edge Function: Webhook de Pagamento PIX para Liberação Automática de Empresas SaaS
// Deploy: supabase functions deploy saas-pix-webhook
// Secrets necessários no Supabase:
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SAAS_WEBHOOK_SECRET

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-webhook-secret',
};

interface WebhookPayload {
  event?: string;
  email?: string;
  password?: string;
  company_name?: string;
  document?: string;
  city?: string;
  owner_name?: string;
  plan?: string;
  status?: 'active' | 'trial' | 'past_due' | 'canceled';
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const expectedSecret = Deno.env.get('SAAS_WEBHOOK_SECRET');
    const providedSecret = req.headers.get('x-webhook-secret');
    if (expectedSecret && providedSecret !== expectedSecret) {
      return new Response(JSON.stringify({ error: 'Assinatura de webhook inválida.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = (await req.json()) as WebhookPayload;
    const email = body.email?.trim().toLowerCase();
    const companyName = body.company_name?.trim();

    if (!email || !companyName) {
      return new Response(JSON.stringify({ error: 'Informe email e company_name.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });

    // 1. Localiza ou cria usuário no Supabase Auth já confirmado
    const { data: listData } = await admin.auth.admin.listUsers();
    let userId = listData?.users?.find((u) => u.email?.toLowerCase() === email)?.id;

    if (!userId) {
      const { data: createdUser, error: userErr } = await admin.auth.admin.createUser({
        email,
        password: body.password || crypto.randomUUID(),
        email_confirm: true,
        user_metadata: {
          pending_owner_name: body.owner_name || 'Proprietário',
        },
      });
      if (userErr || !createdUser.user) {
        throw new Error(userErr?.message || 'Erro ao criar usuário Auth.');
      }
      userId = createdUser.user.id;
    }

    // 2. Verifica se já possui empresa vinculada ou cria nova empresa ativa
    const { data: existingMember } = await admin
      .from('company_members')
      .select('company_id')
      .eq('user_id', userId)
      .maybeSingle();

    let companyId = existingMember?.company_id as string | undefined;

    if (companyId) {
      await admin
        .from('companies')
        .update({
          saas_plan: body.plan || 'pro',
          saas_status: body.status || 'active',
        })
        .eq('id', companyId);
    } else {
      const { data: newCompany, error: compErr } = await admin
        .from('companies')
        .insert({
          name: companyName,
          trade_name: companyName,
          document: body.document || null,
          city: body.city || null,
          saas_plan: body.plan || 'pro',
          saas_status: body.status || 'active',
        })
        .select('id')
        .single();

      if (compErr || !newCompany) {
        throw new Error(compErr?.message || 'Erro ao criar empresa.');
      }
      companyId = newCompany.id;

      await admin.from('company_members').insert({
        company_id: companyId,
        user_id: userId,
        role: 'owner',
        display_name: body.owner_name || 'Proprietário',
        is_active: true,
      });
    }

    return new Response(
      JSON.stringify({ ok: true, user_id: userId, company_id: companyId }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Erro interno' }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
