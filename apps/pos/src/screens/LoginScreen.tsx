import React, { useState } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useSessionStore } from '../stores/sessionStore';
import { syncCatalog } from '../lib/sync/catalogSync';
import db from '../lib/db/schema';
import type { CashierSession } from '../types/pos';

// Helper: SHA-256 via SubtleCrypto
export async function hashPin(pin: string): Promise<string> {
  const salt = 'simora-pos-v1';
  const data = new TextEncoder().encode(salt + pin);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

interface Props {
  onLoginSuccess: () => void;
}

export default function LoginScreen({ onLoginSuccess }: Props) {
  const { setSession } = useSessionStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingStatus, setLoadingStatus] = useState<string>('');

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setError('يرجى إدخال البريد الإلكتروني وكلمة المرور');
      return;
    }

    if (!isSupabaseConfigured) {
      setError('لم يتم إعداد الاتصال بالخادم الرئيسي — يرجى التأكد من اتصال الإنترنت');
      return;
    }

    setLoading(true);
    setLoadingStatus('جارٍ التحقق من بيانات الدخول...');

    try {
      // 1. Authenticate with Supabase Auth (Dashboard Credentials)
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (authError || !authData.user) {
        throw new Error('البريد الإلكتروني أو كلمة المرور غير صحيحة');
      }

      setLoadingStatus('تم التحقق بنجاح! جارٍ تحميل بيانات الفرع والمخزون...');

      // 2. Fetch the user's tenant from tenant_members
      const { data: membership, error: memError } = await supabase
        .from('tenant_members')
        .select('tenant_id, role, permissions, tenants(id, name, slug)')
        .eq('user_id', authData.user.id)
        .eq('is_active', true)
        .maybeSingle();

      if (memError || !membership) {
        // Fallback: Check if there is an active tenant in metadata/localStorage
        const storedTenantId = typeof localStorage !== 'undefined' ? localStorage.getItem('simora_pos_tenant_id') : null;
        if (!storedTenantId) {
          throw new Error('هذا الحساب غير مربوط بأي متجر أو فرع مصرح به');
        }
      }

      const tenantId = membership?.tenant_id || (typeof localStorage !== 'undefined' ? localStorage.getItem('simora_pos_tenant_id') : '') || '';
      const tenantData = membership?.tenants as unknown as { id: string; name: string; slug: string } | undefined;
      const tenantName = tenantData?.name || 'SIMORA';
      const tenantSlug = tenantData?.slug || 'simora';

      // 3. Persist activation and tenant metadata in Dexie and localStorage
      const activeDeviceId = (typeof localStorage !== 'undefined' && localStorage.getItem('simora_pos_device_id')) || 'POS-01';
      const activePrefix = (typeof localStorage !== 'undefined' && localStorage.getItem('simora_pos_device_prefix')) || 'P1';

      if (tenantId) {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('simora_pos_tenant_id', tenantId);
        }
        await db.metadata.put({
          key: 'activation_state',
          value: {
            tenant_id: tenantId,
            device_id: activeDeviceId,
            tenant_name: tenantName,
            tenant_slug: tenantSlug,
            user_id: authData.user.id,
            email: authData.user.email,
            activated_at: new Date().toISOString(),
          },
        });
      }

      // 4. Force full catalog sync from Supabase using this tenant_id
      setLoadingStatus('جارٍ مزامنة المنتجات والمخزون للفرع...');
      try {
        await syncCatalog(true);
      } catch (syncErr) {
        console.warn('[LoginScreen] Catalog sync warning:', syncErr);
      }

      // 5. Establish Cashier Session
      const fullName = (authData.user.user_metadata?.full_name as string) || authData.user.email || 'الكاشير';
      const userRole = (membership?.role as string) || 'owner';

      const session: CashierSession = {
        user_id: authData.user.id,
        full_name: fullName,
        role: userRole as 'owner' | 'admin' | 'cashier',
        pin_hash: '',
        permissions: (membership?.permissions as Record<string, boolean>) || {
          pos_sell: true,
          pos_return: true,
          pos_discount_unlimited: true,
        },
        device_id: activeDeviceId,
        device_prefix: activePrefix,
        shift_id: null,
      };

      // Cache session in Dexie cashier_sessions for offline access
      await db.cashier_sessions.put(session);

      setSession(session);
      onLoginSuccess();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'فشل تسجيل الدخول';
      setError(msg);
    } finally {
      setLoading(false);
      setLoadingStatus('');
    }
  }

  const containerStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '100vh',
    background: '#141414',
    color: '#f5f5f5',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    direction: 'rtl',
  };

  const cardStyle: React.CSSProperties = {
    background: '#1f1f1f',
    border: '1px solid #333333',
    borderRadius: '6px',
    padding: '40px 36px',
    width: '380px',
    boxShadow: '0 20px 40px rgba(0,0,0,0.6)',
    textAlign: 'center',
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '12px 14px',
    background: '#141414',
    border: '1px solid #3a3a3a',
    borderRadius: '4px',
    color: '#f5f5f5',
    fontSize: '0.95rem',
    boxSizing: 'border-box',
    outline: 'none',
    transition: 'border-color 0.2s',
  };

  const buttonStyle: React.CSSProperties = {
    width: '100%',
    padding: '14px',
    background: loading ? '#6b5832' : '#c9a96e',
    color: '#141414',
    border: 'none',
    borderRadius: '4px',
    fontSize: '1rem',
    fontWeight: 700,
    cursor: loading ? 'not-allowed' : 'pointer',
    marginTop: '10px',
    transition: 'background 0.2s',
  };

  return (
    <div style={containerStyle}>
      <div style={cardStyle}>
        <div style={{ color: '#c9a96e', fontSize: '1.75rem', fontWeight: 800, letterSpacing: '0.15em', marginBottom: '6px' }}>
          SIMORA POS
        </div>
        <div style={{ color: '#888', fontSize: '0.85rem', marginBottom: '28px' }}>
          تسجيل الدخول بالنظام الموحد
        </div>

        {error && (
          <div style={{ background: '#3b1c1c', border: '1px solid #7f2323', color: '#f87171', padding: '10px 12px', borderRadius: '4px', fontSize: '0.82rem', marginBottom: '18px', textAlign: 'right' }}>
            {error}
          </div>
        )}

        {loadingStatus && (
          <div style={{ background: '#1c2e1c', border: '1px solid #285428', color: '#4ade80', padding: '10px 12px', borderRadius: '4px', fontSize: '0.82rem', marginBottom: '18px', textAlign: 'center' }}>
            ⏳ {loadingStatus}
          </div>
        )}

        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '16px', textAlign: 'right' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: '#aaa', marginBottom: '6px' }}>
              البريد الإلكتروني (المسجل باللوحة)
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="مثال: tagamoa@simora.shop"
              disabled={loading}
              required
              autoFocus
              dir="ltr"
              style={inputStyle}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: '#aaa', marginBottom: '6px' }}>
              كلمة المرور
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              disabled={loading}
              required
              dir="ltr"
              style={inputStyle}
            />
          </div>

          <button type="submit" disabled={loading} style={buttonStyle}>
            {loading ? 'جارٍ تسجيل الدخول والمزامنة...' : 'دخول إلى نقطة البيع'}
          </button>
        </form>

        <div style={{ marginTop: '24px', paddingTop: '16px', borderTop: '1px solid #2a2a2a', color: '#666', fontSize: '0.75rem', lineHeight: 1.6 }}>
          سجّل دخولك بحساب الفرع أو الكاشير المعتمد في الـ Dashboard لتحميل الكتالوج والمخزون مباشرة.
        </div>
      </div>
    </div>
  );
}
