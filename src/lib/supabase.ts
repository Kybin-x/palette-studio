import { createClient } from "@supabase/supabase-js";
import type { Palette } from "../types";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(url && anonKey);
export const supabase = isSupabaseConfigured ? createClient(url!, anonKey!) : null;

export async function signInWithEmail(email: string) {
  if (!supabase) throw new Error("Supabase 尚未配置");
  const { error } = await supabase.auth.signInWithOtp({ email });
  if (error) throw error;
}

export async function getCurrentUser() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data.user;
}

export async function fetchPalettes() {
  if (!supabase) return [];
  const { data, error } = await supabase.from("palettes").select("*").order("updated_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Palette[];
}

export async function savePalette(palette: Palette) {
  if (!supabase) throw new Error("Supabase 尚未配置");
  const user = await getCurrentUser();
  if (!user) throw new Error("请先登录再保存到云端");
  const payload = {
    name: palette.name,
    colors: palette.colors,
    source_type: palette.source_type,
    source_metadata: palette.source_metadata,
    user_id: user.id,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = palette.id
    ? await supabase.from("palettes").update(payload).eq("id", palette.id).select().single()
    : await supabase.from("palettes").insert(payload).select().single();
  if (error) throw error;
  return data as Palette;
}

export async function deletePalette(id: string) {
  if (!supabase) throw new Error("Supabase 尚未配置");
  const { error } = await supabase.from("palettes").delete().eq("id", id);
  if (error) throw error;
}
