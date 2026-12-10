# AGENTS.md — `src/shared/ui`

Instruções para agentes que criam ou alteram componentes compartilhados nesta pasta. Siga estas regras sempre que trabalhar em `src/shared/ui/` ou `src/shared/lib/tv.ts`.

## Contexto

- Biblioteca de componentes reutilizáveis da aplicação, derivada do frame **Design System** do arquivo Pencil (acesse via Pencil MCP; arquivos `.pen` não podem ser lidos com Read/Grep).
- Estilização: **Tailwind CSS v4** + **tailwind-variants**, usando apenas os tokens de `src/styles/globals.css`.
- Vitrine de todos os componentes: rota `/ui` → `src/pages/design-system.tsx`.
- Gerenciador de pacotes: **pnpm** (rode os comandos em `web/`).

## Stack permitida

| Biblioteca | Uso |
|---|---|
| `tailwindcss` / `@tailwindcss/vite` | Estilização utilitária e tema (`@theme`) |
| `tailwind-variants` | Variantes, slots e merge de classes |
| `lucide-react` | Ícones (mesma biblioteca usada no Pencil) |
| `@radix-ui/react-*` | Primitivas acessíveis para componentes interativos complexos |

- **Não instale dependências sem consultar o usuário** — inclusive novos pacotes `@radix-ui/react-*`.
- **Não instale `tailwind-merge`**: o `tailwind-variants` v4 já tem merger embutido.

## Estrutura de arquivos

```
shared/
├── lib/
│   └── tv.ts              # instância configurada de tv() + helper cn()
└── ui/
    ├── AGENTS.md
    ├── index.ts           # barrel: reexporta todos os componentes
    ├── <componente>/
    │   ├── <componente>.tsx
    │   ├── <arquivo>.ts   # (opcional) tipos/constantes não-componentes
    │   └── index.ts       # export * from './<componente>'
    └── menu/
        └── menu.styles.ts # estilos compartilhados entre componentes
```

- Uma pasta por componente, nome em `kebab-case`.
- Todo componente novo deve ser adicionado ao barrel `shared/ui/index.ts`.
- Consumidores importam pelo barrel (`shared/ui`), nunca do arquivo interno.
- Arquivos `.tsx` exportam **apenas componentes** (regra `react-refresh/only-export-components`). Constantes, tipos de domínio e funções vão para um `.ts` irmão.
- Estilos usados por mais de um componente vão para um `*.styles.ts` próprio.

## Tema e tokens

- **Nunca** use hex soltos para cores do design. Use tokens: `bg-bg`, `bg-surface`, `border-border`, `text-fg`, `text-text-secondary`, `text-muted`, `text-accent`, `bg-accent-12`, `text-accent-soft`, `text-placeholder`, `bg-surface-raised`, `text-disabled-text`, `border-outline`, cores de status (`pendente`, `pago`, `falhou`, `enviado`, `entregue`, `positivo-kpi`, `danger`) etc. Consulte `globals.css` para a lista completa.
- Variações de opacidade: modificador sobre o token (`bg-accent/12`, `border-white/15`), não crie tokens novos para isso.
- Tipografia: famílias `font-display | font-sans | font-ui | font-mono`; escala `text-display | text-h1 | text-h2 | text-h3 | text-title | text-price | text-body-lg | text-body | text-eyebrow | text-caption | text-label` (cada token já define tamanho, line-height, tracking e peso).
- Token novo é necessário? Adicione ao `@theme` em `globals.css`. Se for tamanho de texto (`--text-*`), registre-o também na lista em `shared/lib/tv.ts`.

## `tv` e `cn`

- Importe `tv` (e `VariantProps`) **sempre** de `shared/lib/tv`, **nunca** de `tailwind-variants`. A instância local conhece os tokens tipográficos; sem ela o merger trata `text-h1` como cor e descarta `text-fg` (ou vice-versa).
- Use `cn(...)` de `shared/lib/tv` para juntar classes condicionais sem variantes.

## Regras de construção

### 1. Estilos com `tv()`

- Declare no topo do arquivo, fora do componente.
- Vários elementos → **slots** (`root`, `icon`, `label`…). Elemento único → `base`.
- Estados visuais são **variants** (`variant`, `size`, `active`, `tone`, `state`…), sempre com `defaultVariants`.
- Se os slots não dependem de props, instancie uma vez no módulo: `const styles = x()`.
- Variantes que espelham um tipo de domínio usam `satisfies Record<Tipo, …>` para garantir cobertura.

### 2. Props e tipagem

- Props = `ComponentProps<'elemento'>` (ou `ComponentProps<typeof Primitive>`) `& VariantProps<typeof estilos>` + props próprias.
- Repasse `className` e `...props` ao elemento raiz da parte. Aplique `className` via `slot({ className })` para que sobrescreva as classes internas.
- React 19: `ref` é prop comum — **não** use `forwardRef`.
- `<button>` com `type="button"` por padrão.

### 3. Composição

Escolha o formato pela complexidade:

- **Simples** (um elemento, poucas partes opcionais): função exportada diretamente, configurada por props. Partes auxiliares são exportadas como componentes irmãos nomeados (`XIcon`), **não** via `Object.assign` (quebra o Fast Refresh/lint).
- **Composto** (várias regiões de conteúdo): cada parte é uma função pequena e o arquivo exporta um **namespace**:

  ```tsx
  export const Componente = { Root, Header, Title }
  // uso: <Componente.Root><Componente.Title>…</Componente.Title></Componente.Root>
  ```

  - `Root` é o contêiner e dono do estado/variantes.
  - Partes são finas: aplicam o slot e repassam props.
  - O consumidor controla ordem, presença e conteúdo das partes. Não receba arrays/objetos de dados para renderizar internamente.

### 4. Estado compartilhado entre partes

- Variante/estado do `Root` que afeta filhos (ativo, etapa, valor) é compartilhado via **React Context** (`createContext` + `use()`), sem repetir props nas partes.
- Hooks de contexto obrigatórios lançam erro descritivo quando usados fora do `Root`.
- Componentes com valor seguem o padrão **controlado/não-controlado**: `value` + `onValueChange` + `defaultValue`.

### 5. Primitivas Radix

- Use Radix para comportamento complexo de acessibilidade (select, menus, dialogs, popovers, tooltips…). Não reimplemente foco/teclado/click-outside à mão.
- O wrapper só estiliza: reexporte as partes sem estilo (`Root`, `Trigger`, `Group`…) e envolva as que precisam de classe.
- Estilize estados por atributos de dados do Radix (`data-[state=checked]:`, `data-highlighted:`, `data-disabled:`).
- Conteúdo flutuante sempre dentro do `Portal` correspondente.

### 6. Ícones

- Use `lucide-react`, com o mesmo nome de ícone usado no Pencil.
- O tamanho é controlado pelo componente (slot com `[&>svg]:size-full` ou `size-*`), não pelo consumidor.
- Ícones decorativos recebem `aria-hidden`; botões só com ícone recebem `aria-label`.

### 7. Acessibilidade

- Use o elemento semântico correto (`button`, `a`, `ol/li`, `output`, `time`, `article`, `header`…).
- Exponha estado por ARIA: `aria-pressed`, `aria-current`, `aria-expanded`, `role="progressbar"` + `aria-value*`.
- Foco visível em interativos: `focus-visible:ring-2 focus-visible:ring-accent/60`.
- Prefira estilos derivados de atributos (`disabled:`, `aria-expanded:`, `data-*:`) a classes condicionais em JS.

### 8. Idioma

- Textos de interface, `aria-label` e comentários em **português**. Nomes de componentes, props e arquivos em **inglês**.

## Fluxo para criar um componente

1. Ler as specs no Pencil via MCP (cores, espaçamento, raio, tipografia, ícones, estados).
2. Mapear valores do design para tokens existentes; só criar token novo se não houver equivalente.
3. Criar `shared/ui/<nome>/<nome>.tsx` + `index.ts` e adicionar ao barrel `shared/ui/index.ts`.
4. Escolher formato (simples ou composto + Context) e implementar seguindo as regras acima.
5. Adicionar exemplo com todos os estados/variantes em `src/pages/design-system.tsx`.
6. Validar: `pnpm build` e `pnpm lint` sem erros.
