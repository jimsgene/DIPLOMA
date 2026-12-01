import { useProfile } from '@/auth/AuthProvider'
import { fetchProjectBundle } from '@/lib/api'
import { supabase, unwrap } from '@/lib/supabase'
import { useAsync } from '@/lib/useAsync'

/** Нэвтэрсэн оюутны дипломын бүх мэдээлэл (байхгүй бол null) */
export function useMyThesis() {
  const profile = useProfile()
  return useAsync(async () => {
    const row = unwrap(await supabase.from('thesis_projects').select('id').eq('student_id', profile.id).maybeSingle()) as { id: string } | null
    if (!row) return null
    return fetchProjectBundle(row.id)
  }, [profile.id])
}
