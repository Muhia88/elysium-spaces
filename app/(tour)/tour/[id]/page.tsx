import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { listStaticTourIds, loadTourById } from "@/lib/tour/loader";
import { TourViewer } from "@/components/tour/TourViewer";

export function generateStaticParams() {
  return listStaticTourIds().map((id) => ({ id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const tour = await loadTourById(id);
  if (!tour) {
    return { title: "Tour not found" };
  }
  return {
    title: `${tour.title} · 3D Tour`,
    description: `${tour.title} — ${tour.subtitle}. Walk through the residence in 3D.`,
  };
}

export default async function TourPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const tour = await loadTourById(id);
  if (!tour) notFound();

  return <TourViewer tour={tour} />;
}
