import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";

const LazyToasters = () => (
  <>
    <Toaster />
    <Sonner position="top-center" richColors closeButton duration={3000} />
  </>
);

export default LazyToasters;
