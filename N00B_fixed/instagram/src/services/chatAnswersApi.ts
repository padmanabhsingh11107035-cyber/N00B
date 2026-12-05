// Votes on chat polls and answers to chat events (migration 20261205000001_chat_polls_events.sql).
import { supabase } from './supabase';

export type Answers = Record<string, { u: string; c: number[] }[]>;

export async function fetchChatAnswers(chatId: string, messageIds: string[]): Promise<Answers | null> {
  const ids = messageIds.filter((id) => !!id && !id.startsWith('temp_')).slice(-100);
  if (!ids.length) return {};
  try {
    const { data, error } = await supabase.rpc('chat_answers_for', { p_chat: chatId, p_messages: ids });
    if (error || !data || typeof data !== 'object') return null;
    return data as Answers;
  } catch {
    return null;
  }
}

export async function setChatAnswer(messageId: string, choice: number[]): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.rpc('chat_answer_set', { p_message: messageId, p_choice: choice });
    if (error) {
      const missing = /chat_answer_set|function .* does not exist|schema cache/i.test(error.message || '');
      return { success: false, error: missing ? 'Voting is being switched on. Please try again in a little while.' : error.message || 'Could not save your answer.' };
    }
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Could not save your answer.' };
  }
}
