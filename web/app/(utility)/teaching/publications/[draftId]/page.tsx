import { Suspense } from 'react'
import { PublicationEditorScreen } from '@/features/teaching/publication-editor'

export default async function Page({ params }: { params: Promise<{ draftId: string }> }) {
  const { draftId } = await params
  return <Suspense><PublicationEditorScreen id={draftId} /></Suspense>
}
