import Workspace from '../../components/workspace';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
export default async function Page() {
  if ((await cookies()).has('triprescue-passenger')) redirect('/');
  return <Workspace />;
}
