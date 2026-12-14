import { Suspense } from 'react'
import { ResourceLibrary } from '@/features/teaching/resource-library'

export default function Page() {
  return <Suspense><ResourceLibrary /></Suspense>
}
