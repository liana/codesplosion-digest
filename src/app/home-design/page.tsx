import { Header } from "../../components/Header.tsx";
import { Placeholder } from "../../components/Placeholder.tsx";

export default function Page() {
  return (
    <>
      <Header current="/home-design" />
      <Placeholder title="Home & Design" blurb="Interior design business, spatial and AI visualization, and trade procurement" />
    </>
  );
}
