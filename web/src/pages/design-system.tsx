import { ArrowRight, Settings, CreditCard, Package, Send, ShoppingCart, Truck, User, Users } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import {
  Avatar,
  Button,
  ButtonIcon,
  CartIndicator,
  DropdownMenu,
  FilterChip,
  KpiCard,
  NavLink,
  OrderCard,
  ProductCard,
  QuantityStepper,
  SearchInput,
  Select,
  SidebarItem,
  StatusTag,
  StockProgress,
  Timeline,
  type OrderStatus,
} from '../shared/ui'
import hero from '../shared/assets/hero.png'

const statuses: OrderStatus[] = ['pendente', 'pago', 'falhou', 'enviado', 'entregue']

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-5">
      <h2 className="font-ui text-eyebrow text-accent uppercase">{title}</h2>
      <div className="flex flex-wrap items-start gap-6">{children}</div>
    </section>
  )
}

/** Vitrine dos componentes de `shared/ui` (rota `/ui`). */
export function DesignSystemPage() {
  const [filter, setFilter] = useState('Todos')
  const [qty, setQty] = useState(1)
  const [expanded, setExpanded] = useState(false)

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-14 p-12">
      <h1 className="font-display text-h1">Design System</h1>

      <Section title="Botões">
        <Button>
          Comprar agora
          <ButtonIcon><ArrowRight /></ButtonIcon>
        </Button>
        <Button variant="secondary">Ver lookbook</Button>
        <Button disabled>
          Comprar agora
          <ButtonIcon><ArrowRight /></ButtonIcon>
        </Button>
        <Button size="sm">Trocar</Button>
        <Button size="sm" variant="secondary">Cancelar</Button>
        <Button size="xs">
          <ButtonIcon size="xs"><Send /></ButtonIcon>
          Enviar
        </Button>
        <Button size="xs" disabled>
          <ButtonIcon size="xs"><Send /></ButtonIcon>
          Enviar
        </Button>
      </Section>

      <Section title="Filtros">
        {['Todos', 'Camisetas', 'Calças', 'Tênis'].map((label) => (
          <FilterChip key={label} active={filter === label} onClick={() => setFilter(label)}>
            {label}
          </FilterChip>
        ))}
      </Section>

      <Section title="Select / Dropdown">
        <Select.Root defaultValue="carlos">
          <Select.Trigger icon={<User />} className="w-56">
            <Select.Value />
          </Select.Trigger>
          <Select.Content>
            <Select.Item value="carlos">Carlos (Admin)</Select.Item>
            <Select.Item value="ana">Ana Souza</Select.Item>
          </Select.Content>
        </Select.Root>

        <Select.Field className="w-80">
          <Select.Label>Cartão</Select.Label>
          <Select.Root defaultValue="0001">
            <Select.Trigger icon={<CreditCard />}>
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="0001" tone="success">Final 0001 - Compra aprovada</Select.Item>
              <Select.Item value="0002" tone="danger">Final 0002 - Recusado (sem saldo)</Select.Item>
              <Select.Item value="0003" tone="warning">Final 0003 - Gateway instável</Select.Item>
              <Select.Item value="0004" tone="neutral">Final 0004 - Gateway fora do ar</Select.Item>
            </Select.Content>
          </Select.Root>
        </Select.Field>

        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <Button size="sm" variant="secondary">Ações</Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content>
            <DropdownMenu.Label>Pedido #4826</DropdownMenu.Label>
            <DropdownMenu.Item>Ver detalhes</DropdownMenu.Item>
            <DropdownMenu.Separator />
            <DropdownMenu.Item tone="danger">Cancelar pedido</DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Root>
      </Section>

      <Section title="Quantidade, status e avatar">
        <QuantityStepper.Root value={qty} onValueChange={setQty} max={10}>
          <QuantityStepper.Decrement />
          <QuantityStepper.Value />
          <QuantityStepper.Increment />
        </QuantityStepper.Root>
        {statuses.map((s) => <StatusTag key={s} status={s} />)}
        <Avatar.Group>
          <Avatar.Root><Avatar.Initials>AS</Avatar.Initials></Avatar.Root>
          <Avatar.Name>Ana Souza</Avatar.Name>
        </Avatar.Group>
      </Section>

      <Section title="Navegação">
        <nav className="flex items-center gap-8">
          <NavLink href="#">Produtos</NavLink>
          <NavLink href="#" active>Pedidos</NavLink>
          <CartIndicator count={3} />
        </nav>
        <div className="flex flex-col gap-1">
          <SidebarItem.Root href="#" active>
            <SidebarItem.Icon><ShoppingCart /></SidebarItem.Icon>
            <SidebarItem.Label>Pedidos</SidebarItem.Label>
          </SidebarItem.Root>
          <SidebarItem.Root href="#">
            <SidebarItem.Icon><Users /></SidebarItem.Icon>
            <SidebarItem.Label>Clientes</SidebarItem.Label>
          </SidebarItem.Root>
          <SidebarItem.Root href="#" disabled>
            <SidebarItem.Icon><Settings /></SidebarItem.Icon>
            <SidebarItem.Label>Configurações</SidebarItem.Label>
          </SidebarItem.Root>
        </div>
      </Section>

      <Section title="Formulário e dados">
        <SearchInput placeholder="Buscar pedido ou cliente" />
        <KpiCard.Root>
          <KpiCard.Label>Receita</KpiCard.Label>
          <KpiCard.Row>
            <KpiCard.Value>R$ 284.920</KpiCard.Value>
            <KpiCard.Delta>+12,4%</KpiCard.Delta>
          </KpiCard.Row>
        </KpiCard.Root>
        <div className="flex flex-col gap-5">
          {[
            ['Tênis Night Court', 12, 16],
            ['Camiseta Pulse', 84, 70],
          ].map(([name, units, pct]) => (
            <StockProgress.Root key={name}>
              <StockProgress.Header>
                <StockProgress.Name>{name}</StockProgress.Name>
                <StockProgress.Quantity low={Number(pct) < 20}>{units} un.</StockProgress.Quantity>
              </StockProgress.Header>
              <StockProgress.Bar value={Number(pct)} />
            </StockProgress.Root>
          ))}
        </div>
        <Timeline.Root className="w-75">
          <Timeline.Step>
            <Timeline.Icon><Package /></Timeline.Icon>
            <Timeline.Content>
              <Timeline.Title>Pedido confirmado</Timeline.Title>
              <Timeline.Date>13/05/2026 às 19:42</Timeline.Date>
            </Timeline.Content>
          </Timeline.Step>
          <Timeline.Step state="current">
            <Timeline.Icon><Truck /></Timeline.Icon>
            <Timeline.Content>
              <Timeline.Title>Produto enviado</Timeline.Title>
              <Timeline.Date>14/05/2026 às 08:10</Timeline.Date>
            </Timeline.Content>
          </Timeline.Step>
        </Timeline.Root>
      </Section>

      <Section title="Cards">
        <ProductCard.Root>
          <ProductCard.Media>
            <ProductCard.Image src={hero} alt="Camiseta Pulse" />
            <ProductCard.Tag>Camisetas</ProductCard.Tag>
          </ProductCard.Media>
          <ProductCard.Info>
            <ProductCard.Details>
              <ProductCard.Name>Camiseta Pulse</ProductCard.Name>
              <ProductCard.Meta>3 cores disponíveis</ProductCard.Meta>
            </ProductCard.Details>
            <ProductCard.Price>R$ 149</ProductCard.Price>
          </ProductCard.Info>
        </ProductCard.Root>

        <OrderCard.Root className="flex-1">
          <OrderCard.Header>
            <OrderCard.Id>
              <OrderCard.Title>Pedido #4826</OrderCard.Title>
              <OrderCard.Meta>04/12/2026 · 1 item</OrderCard.Meta>
            </OrderCard.Id>
            <OrderCard.Total>R$ 169,00</OrderCard.Total>
            <StatusTag status="pago" />
            <OrderCard.Toggle expanded={expanded} onClick={() => setExpanded((v) => !v)} />
          </OrderCard.Header>
          {expanded && <OrderCard.Body className="text-muted">Itens do pedido…</OrderCard.Body>}
        </OrderCard.Root>
      </Section>
    </main>
  )
}
