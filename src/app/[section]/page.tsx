import Workspace from '../../components/workspace';
import { notFound } from 'next/navigation';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  if ((await cookies()).has('triprescue-passenger')) redirect('/');
  const { section } = await params;
  if (
    !['trips', 'cases', 'approvals', 'policies', 'activity', 'settings', 'voice', 'sales'].includes(
      section,
    )
  )
    notFound();
  return <Workspace />;
}
