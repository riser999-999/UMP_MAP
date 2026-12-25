import { Suspense } from "react";
import UmpMap from "@/components/UmpMap";

export default function Page() {
  return (
    <Suspense fallback={<div className="message">Lade Spieltage …</div>}>
      <UmpMap />
    </Suspense>
  );
}
