import { Link } from 'react-router-dom'
import { ArrowRight, FilePlus2 } from 'lucide-react'
import { Card, EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/ui'
import { InspectionList, PeopleCard, ReviewCard, ScoreSummaryCard, TopicDetailsCard } from '@/components/thesis'
import { useMyThesis } from './useMyThesis'

export function MyThesisPage() {
  const { data: bundle, loading, error, reload } = useMyThesis()
  if (loading) return <LoadingState />
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (!bundle) {
    return (
      <>
        <PageHeader title="Миний диплом" />
        <Card>
          <EmptyState
            icon={<FilePlus2 className="size-5" />}
            title="Дипломын сэдэв бүртгэгдээгүй байна"
            action={
              <Link to="/student/topic" className="inline-flex h-10 items-center gap-2 rounded-md bg-navy-900 px-4 text-sm font-medium text-white hover:bg-navy-800">
                Сэдэв санал болгох <ArrowRight className="size-4" />
              </Link>
            }
          />
        </Card>
      </>
    )
  }
  return (
    <>
      <PageHeader title="Миний диплом" description="Сэдэв, удирдагч, үзлэгийн явц, оноо болон шүүмжийн мэдээлэл" />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <InspectionList bundle={bundle} />
          <ReviewCard bundle={bundle} />
          <TopicDetailsCard bundle={bundle} />
        </div>
        <div className="space-y-6">
          <ScoreSummaryCard bundle={bundle} />
          <PeopleCard bundle={bundle} />
        </div>
      </div>
    </>
  )
}
