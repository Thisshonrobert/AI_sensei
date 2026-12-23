import { Review } from '@/components/review';
export default async function ReviewPage({searchParams}:{searchParams:Promise<{start?:string}>}){const {start}=await searchParams;return <><h1>Daily recall</h1><p className="lead">Scroll, answer and check. Every answer saves by itself.</p><Review initialStart={['reviews','learning'].includes(start||'')?start:undefined}/></>;}
