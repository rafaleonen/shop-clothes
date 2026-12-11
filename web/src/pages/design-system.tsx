import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  CreditCard,
  Equal,
  Eye,
  EyeOff,
  Package,
  PackagePlus,
  Pencil,
  Plus,
  Send,
  Settings,
  ShoppingCart,
  SlidersHorizontal,
  Trash2,
  Truck,
  User,
  Users,
  X,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import {
  AddValueInput,
  Avatar,
  Breadcrumb,
  Button,
  ButtonIcon,
  CartIndicator,
  ColorSwatch,
  Combobox,
  DropdownMenu,
  Dropzone,
  Field,
  FilterChip,
  FormCard,
  HistoryItem,
  IconButton,
  ImageSlot,
  Input,
  KpiCard,
  NavLink,
  OptionChip,
  OrderCard,
  Pagination,
  ProductCard,
  QuantityStepper,
  ResultRow,
  SearchInput,
  SearchResultItem,
  SegmentedControl,
  Select,
  SidebarItem,
  StatusTag,
  StockProgress,
  StockValue,
  Switch,
  Tag,
  Textarea,
  Timeline,
  type OrderStatus,
  type PublishStatus,
} from '../shared/ui'
import hero from '../shared/assets/hero.png'

const statuses: OrderStatus[] = [
  'pendente',
  'pago',
  'falhou',
  'enviado',
  'entregue',
  'entrega-falhou',
  'estornado',
]
const publishStatuses: PublishStatus[] = ['ativo', 'rascunho', 'arquivado']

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
  const [page, setPage] = useState(1)
  const [published, setPublished] = useState(true)
  const [movement, setMovement] = useState('entrada')
  const [batchQty, setBatchQty] = useState(12)
  const [colors, setColors] = useState([
    { name: 'Branca', hex: '#F4F4F5' },
    { name: 'Preta', hex: '#1A1A1A' },
  ])
  const [sizes, setSizes] = useState(['P', 'M', 'G'])
  const [uploads, setUploads] = useState<string[]>([])
  const [comboQuery, setComboQuery] = useState('')
  const [comboOpen, setComboOpen] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const comboResults = ['Tênis Volt Runner', 'Tênis Night Court', 'Tênis Halo Low'].filter((name) =>
    name.toLowerCase().includes(comboQuery.trim().toLowerCase()),
  )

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
        <QuantityStepper.Root variant="large" value={qty} onValueChange={setQty} max={10}>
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

        <ProductCard.Root size="lg" className="w-75">
          <ProductCard.Media>
            <ProductCard.Image src={hero} alt="Camiseta Pulse" />
            <ProductCard.Tag>Camisetas</ProductCard.Tag>
          </ProductCard.Media>
          <ProductCard.Info>
            <ProductCard.Details>
              <ProductCard.Name>Camiseta Pulse (lg)</ProductCard.Name>
              <ProductCard.Meta>Mídia de 360px</ProductCard.Meta>
            </ProductCard.Details>
            <ProductCard.Price>R$ 149</ProductCard.Price>
          </ProductCard.Info>
        </ProductCard.Root>

        <OrderCard.Root open={expanded} className="flex-1">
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
      <Section title="Botões de ícone e paginação">
        <div className="flex gap-3">
          <IconButton aria-label="Editar"><Pencil /></IconButton>
          <IconButton aria-label="Ajustar estoque"><SlidersHorizontal /></IconButton>
          <IconButton aria-label="Despublicar"><EyeOff /></IconButton>
        </div>
        <div className="flex gap-3">
          <IconButton tone="accent" aria-label="Registrar entrada"><PackagePlus /></IconButton>
          <IconButton tone="accent" aria-label="Publicar"><Eye /></IconButton>
          <IconButton tone="accent" aria-label="Publicar" disabled><Eye /></IconButton>
        </div>
        <div className="flex gap-3">
          <IconButton tone="danger" aria-label="Excluir"><Trash2 /></IconButton>
          <IconButton tone="danger" aria-label="Remover linha"><X /></IconButton>
        </div>
        <div className="flex items-center gap-4">
          <Pagination.Root>
            <Pagination.Previous disabled={page === 1} onClick={() => setPage((p) => p - 1)} />
            <Pagination.Next disabled={page === 3} onClick={() => setPage((p) => p + 1)} />
          </Pagination.Root>
          <span className="font-ui text-caption text-muted">Página {page} de 3</span>
        </div>
        <Button size="sm">
          <ButtonIcon size="sm"><Plus /></ButtonIcon>
          Criar produto
        </Button>
        <Button size="sm" variant="secondary">Cancelar</Button>
        <Breadcrumb.Root>
          <Breadcrumb.Item><Breadcrumb.Link href="#">Estoque</Breadcrumb.Link></Breadcrumb.Item>
          <Breadcrumb.Separator />
          <Breadcrumb.Item><Breadcrumb.Page>Entrada em lote</Breadcrumb.Page></Breadcrumb.Item>
        </Breadcrumb.Root>
      </Section>

      <Section title="Campos de formulário">
        <Field.Root required className="w-75">
          <Field.Label>Nome do produto</Field.Label>
          <Input.Root>
            <Input.Control placeholder="Ex.: Tênis Volt Runner" />
          </Input.Root>
        </Field.Root>
        <Field.Root required className="w-75">
          <Field.Label>Preço</Field.Label>
          <Input.Root>
            <Input.Prefix>R$</Input.Prefix>
            <Input.Control inputMode="decimal" defaultValue="119,00" />
          </Input.Root>
          <Field.Hint>Aplicado a todas as variantes.</Field.Hint>
        </Field.Root>
        <Field.Root required className="w-75">
          <Field.Label>Categoria</Field.Label>
          <Select.Root>
            <Select.Trigger variant="field">
              <Select.Value placeholder="Selecione uma categoria" />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="camisetas">Camisetas</Select.Item>
              <Select.Item value="calcas">Calças</Select.Item>
              <Select.Item value="tenis">Tênis</Select.Item>
            </Select.Content>
          </Select.Root>
        </Field.Root>
        <Field.Root className="w-75">
          <Field.Label>Descrição</Field.Label>
          <Textarea placeholder="Materiais, caimento e detalhes." maxLength={500} />
          <Field.Hint>Até 500 caracteres.</Field.Hint>
        </Field.Root>
        <Field.Root className="w-75">
          <Field.Label>Estoque mínimo</Field.Label>
          <Input.Root>
            <Input.Control inputMode="numeric" defaultValue="12" />
            <Input.Suffix>un.</Input.Suffix>
          </Input.Root>
        </Field.Root>
        <Field.Root className="w-75">
          <Field.Label>Adicionar produto</Field.Label>
          <SearchInput variant="field" placeholder="Buscar por nome ou SKU" />
        </Field.Root>
        <Field.Root invalid className="w-75">
          <Field.Label>SKU</Field.Label>
          <Input.Root>
            <Input.Control defaultValue="SL-TEN" />
          </Input.Root>
          <Field.Hint>SKU já cadastrado.</Field.Hint>
        </Field.Root>
        <SegmentedControl.Root
          aria-label="Tipo de movimentação"
          value={movement}
          onValueChange={setMovement}
          className="w-115"
        >
          <SegmentedControl.Item value="entrada"><ArrowDownToLine aria-hidden />Entrada</SegmentedControl.Item>
          <SegmentedControl.Item value="saida"><ArrowUpFromLine aria-hidden />Saída</SegmentedControl.Item>
          <SegmentedControl.Item value="definir"><Equal aria-hidden />Definir</SegmentedControl.Item>
        </SegmentedControl.Root>
        <div className="flex items-center gap-6">
          <Switch aria-label="Publicado" checked={published} onCheckedChange={setPublished} />
          <Switch aria-label="Desligado" />
          <Switch size="sm" aria-label="Compacto ligado" defaultChecked />
          <Switch size="sm" aria-label="Compacto desligado" />
        </div>
      </Section>

      <Section title="Tags, chips e indicadores">
        {publishStatuses.map((s) => <StatusTag key={s} status={s} />)}
        <Tag>Camisetas</Tag>
        <StockValue tone="low">11</StockValue>
        <StockValue tone="incoming">+24</StockValue>
        <span className="inline-flex items-center gap-1.5">
          <StockValue tone="positive" size="sm">+12</StockValue>
          <StockValue>34</StockValue>
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {colors.map((c) => (
            <OptionChip
              key={c.name}
              swatch={c.hex}
              onRemove={() => setColors((list) => list.filter((x) => x.name !== c.name))}
            >
              {c.name}
            </OptionChip>
          ))}
          <AddValueInput
            placeholder="Adicionar cor"
            onAdd={(name) => setColors((list) => [...list, { name, hex: '#A855F7' }])}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {sizes.map((size) => (
            <OptionChip key={size} onRemove={() => setSizes((list) => list.filter((x) => x !== size))}>
              {size}
            </OptionChip>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <ColorSwatch size="sm" color="#F4F4F5" label="Branca" />
          <ColorSwatch color="#1A1A1A" label="Preta" />
          <ColorSwatch size="lg" color="#A855F7" label="Roxa" />
        </div>
      </Section>

      <Section title="Upload e imagens">
        <Dropzone.Root
          accept="image/*"
          multiple
          onFiles={(files) => setUploads((list) => [...list, ...files.map((f) => f.name)])}
          className="w-80"
        >
          <Dropzone.Icon />
          <Dropzone.Title>Arraste a imagem aqui</Dropzone.Title>
          <Dropzone.Description>ou clique para selecionar</Dropzone.Description>
        </Dropzone.Root>
        <div className="flex gap-3">
          <ImageSlot.Root cover>
            <ImageSlot.Image src={hero} />
            <ImageSlot.CoverTag />
            <ImageSlot.Remove />
          </ImageSlot.Root>
          <ImageSlot.Root>
            <ImageSlot.Image src={hero} />
            <ImageSlot.Remove />
          </ImageSlot.Root>
          <ImageSlot.Add
            multiple
            onFiles={(files) => setUploads((list) => [...list, ...files.map((f) => f.name)])}
          />
        </div>
        {uploads.length > 0 && (
          <p className="w-full font-mono text-[11px] text-muted">Recebidos: {uploads.join(', ')}</p>
        )}
      </Section>

      <Section title="Listas, quantidade e resumo">
        <QuantityStepper.Root variant="input" value={batchQty} onValueChange={setBatchQty} min={0} max={999}>
          <QuantityStepper.Decrement />
          <QuantityStepper.Input />
          <QuantityStepper.Increment />
        </QuantityStepper.Root>
        <QuantityStepper.Root variant="field" value={batchQty} onValueChange={setBatchQty} min={0} max={999}>
          <QuantityStepper.Decrement />
          <QuantityStepper.Input />
          <QuantityStepper.Increment />
        </QuantityStepper.Root>
        <div className="flex w-120 flex-col gap-1">
          <SearchResultItem.Root>
            <SearchResultItem.Thumb src={hero} />
            <SearchResultItem.Text>
              <SearchResultItem.Name>Tênis Night Court</SearchResultItem.Name>
              <SearchResultItem.Meta>SL-TEN-NGT-PT · 9 disponíveis</SearchResultItem.Meta>
            </SearchResultItem.Text>
            <SearchResultItem.Action />
          </SearchResultItem.Root>
          <SearchResultItem.Root added>
            <SearchResultItem.Thumb src={hero} />
            <SearchResultItem.Text>
              <SearchResultItem.Name>Tênis Volt Runner</SearchResultItem.Name>
              <SearchResultItem.Meta>SL-TEN-VOL-BR · 11 disponíveis</SearchResultItem.Meta>
            </SearchResultItem.Text>
            <SearchResultItem.Action />
          </SearchResultItem.Root>
        </div>
        <Field.Root className="w-120">
          <Field.Label>Combobox</Field.Label>
          <Combobox.Root open={comboOpen && comboQuery.trim() !== ''} onOpenChange={setComboOpen}>
            <Combobox.Input
              placeholder="Digite “tên”"
              value={comboQuery}
              onChange={(event) => setComboQuery(event.target.value)}
              onFocus={() => setComboOpen(true)}
            />
            <Combobox.Content>
              <Combobox.Label>{comboResults.length} resultados para “{comboQuery.trim()}”</Combobox.Label>
              <Combobox.List aria-label="Produtos">
                {comboResults.map((name) => (
                  <Combobox.Option
                    key={name}
                    disabled={picked.includes(name)}
                    onSelect={() => setPicked((list) => [...list, name])}
                  >
                    <SearchResultItem.Root added={picked.includes(name)}>
                      <SearchResultItem.Thumb src={hero} />
                      <SearchResultItem.Text>
                        <SearchResultItem.Name>{name}</SearchResultItem.Name>
                      </SearchResultItem.Text>
                      <SearchResultItem.Action />
                    </SearchResultItem.Root>
                  </Combobox.Option>
                ))}
              </Combobox.List>
            </Combobox.Content>
          </Combobox.Root>
        </Field.Root>
        <ul className="flex w-80 flex-col gap-4">
          <HistoryItem.Root>
            <HistoryItem.Icon><ArrowDownToLine /></HistoryItem.Icon>
            <HistoryItem.Content>
              <HistoryItem.Title>Entrada de fornecedor</HistoryItem.Title>
              <HistoryItem.Date dateTime="2026-11-28T09:15">28/11 · 09:15</HistoryItem.Date>
            </HistoryItem.Content>
            <StockValue tone="positive">+20</StockValue>
          </HistoryItem.Root>
          <HistoryItem.Root>
            <HistoryItem.Icon><ArrowUpFromLine /></HistoryItem.Icon>
            <HistoryItem.Content>
              <HistoryItem.Title>Saída por avaria</HistoryItem.Title>
              <HistoryItem.Date dateTime="2026-11-27T16:40">27/11 · 16:40</HistoryItem.Date>
            </HistoryItem.Content>
            <StockValue tone="negative">−3</StockValue>
          </HistoryItem.Root>
        </ul>
        <div className="flex w-75 flex-col gap-3.5">
          <ResultRow label="Disponível" before={11} after={21} />
          <ResultRow label="Reservado" before={2} after={2} />
        </div>
        <FormCard.Root className="w-100">
          <FormCard.Header>
            <FormCard.Title>Informações básicas</FormCard.Title>
            <FormCard.Description>Como o produto aparece no catálogo.</FormCard.Description>
          </FormCard.Header>
          <Field.Root required>
            <Field.Label>Nome do produto</Field.Label>
            <Input.Root>
              <Input.Control placeholder="Ex.: Tênis Volt Runner" />
            </Input.Root>
          </Field.Root>
        </FormCard.Root>
      </Section>
    </main>
  )
}
