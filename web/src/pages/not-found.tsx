import { ArrowRight } from "lucide-react";
import { useMatch, useNavigate } from "react-router";
import { cn } from "../shared/lib/tv";
import { Button, ButtonIcon } from "../shared/ui";

const neonStreaks = [
  { color: "bg-accent", width: "w-225", position: "-left-20 top-[150px]" },
  { color: "bg-pink", width: "w-190", position: "left-155 top-[330px]" },
  { color: "bg-cyan", width: "w-250", position: "left-50 top-[470px]" },
];

/** Página 404. Dentro de `/admin` aponta de volta para o painel; fora, para a loja. */
export function NotFoundPage() {
  const navigate = useNavigate();
  const isAdmin = useMatch("/admin/*") !== null;

  return (
    <section
      className={cn(
        "relative isolate flex flex-col items-center justify-center gap-6 overflow-hidden px-6 text-center",
        isAdmin ? "flex-1 rounded-lg" : "min-h-177",
      )}
    >
      {neonStreaks.map(({ color, width, position }) => (
        <span
          key={color}
          aria-hidden
          className={`absolute -z-10 h-1.5 opacity-50 blur-[44px] ${color} ${width} ${position}`}
        />
      ))}

      <p className="font-ui text-eyebrow text-accent uppercase">Erro 404</p>
      <h1 className="flex flex-col items-center gap-6">
        <span className="font-display text-[220px] leading-[0.9] font-bold tracking-[-10px] text-fg">
          404
        </span>
        <span className="font-display text-[40px] font-bold tracking-[-1px] text-fg">
          Essa página saiu de rolê.
        </span>
      </h1>
      <p className="max-w-130 font-sans text-[17px] leading-normal text-text-secondary">
        O link pode estar quebrado ou o produto não está mais disponível.{" "}
        {isAdmin
          ? "Volte para o painel e continue de onde parou."
          : "Volte para a loja e continue explorando."}
      </p>

      <div className="flex gap-4 pt-4">
        {isAdmin ? (
          <Button onClick={() => navigate("/admin")}>
            Voltar para o painel
            <ButtonIcon>
              <ArrowRight />
            </ButtonIcon>
          </Button>
        ) : (
          <>
            <Button onClick={() => navigate("/")}>
              Voltar para a loja
              <ButtonIcon>
                <ArrowRight />
              </ButtonIcon>
            </Button>
            <Button variant="secondary" onClick={() => navigate("/catalog")}>
              Ver produtos
            </Button>
          </>
        )}
      </div>
    </section>
  );
}
