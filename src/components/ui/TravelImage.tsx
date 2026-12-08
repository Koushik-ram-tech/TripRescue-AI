import Image from 'next/image';
const assets = {
  clouds: {
    file: 'above-clouds',
    alt: 'A passenger aircraft wing seen through a window above soft white clouds',
  },
  terminal: {
    file: 'terminal',
    alt: 'Sunlight across an airport departure lounge with seating and travelers in the distance',
  },
  coast: {
    file: 'coast',
    alt: 'An aerial view of waves meeting a pale sandy shoreline in Quiberville-sur-Mer, France',
  },
};
export function TravelImage({
  scene,
  hero = false,
  sizes = '(max-width: 760px) 100vw, 50vw',
}: {
  scene: keyof typeof assets;
  hero?: boolean;
  sizes?: string;
}) {
  const asset = assets[scene];
  return (
    <Image
      src={`/images/travel/${asset.file}.webp`}
      alt={asset.alt}
      fill
      sizes={sizes}
      preload={hero}
      style={{ objectFit: 'cover' }}
    />
  );
}
