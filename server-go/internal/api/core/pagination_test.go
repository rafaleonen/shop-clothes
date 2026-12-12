package core

import (
	"cmp"
	"reflect"
	"strconv"
	"testing"
)

func key(n int) int { return n }

func ptr[T any](v T) *T { return &v }

func assertPage[T, C any](t *testing.T, got CursorPage[T, C], items []T, next *C) {
	t.Helper()
	if !reflect.DeepEqual(got.Items, items) {
		t.Errorf("items = %v, quer %v", got.Items, items)
	}
	if !reflect.DeepEqual(got.NextCursor, next) {
		t.Errorf("nextCursor = %v, quer %v", got.NextCursor, next)
	}
}

func TestCursorPageOf_ItemAMaisIndicaProximaPagina(t *testing.T) {
	assertPage(t, CursorPageOf([]int{1, 2, 3}, 2, key), []int{1, 2}, ptr(2))
}

func TestCursorPageOf_UltimaPagina(t *testing.T) {
	cases := [][]int{{1, 2}, {1}, {}, nil}
	for _, fetched := range cases {
		want := fetched
		if want == nil {
			want = []int{}
		}
		assertPage(t, CursorPageOf(fetched, 2, key), want, nil)
	}
}

func TestCursorPageOf_AppendNaoSobrescreveOItemAMais(t *testing.T) {
	fetched := []int{1, 2, 3}
	page := CursorPageOf(fetched, 2, key)

	_ = append(page.Items, 99)

	if fetched[2] != 3 {
		t.Errorf("fetched[2] = %d, quer 3", fetched[2])
	}
}

func TestPaginateAfter_PercorreAListaInteira(t *testing.T) {
	all := []int{1, 2, 3, 4, 5}

	first := PaginateAfter(all, CursorPageRequest[int]{PageSize: 2}, key, cmp.Compare[int])
	assertPage(t, first, []int{1, 2}, ptr(2))

	second := PaginateAfter(all, CursorPageRequest[int]{After: first.NextCursor, PageSize: 2}, key, cmp.Compare[int])
	assertPage(t, second, []int{3, 4}, ptr(4))

	last := PaginateAfter(all, CursorPageRequest[int]{After: second.NextCursor, PageSize: 2}, key, cmp.Compare[int])
	assertPage(t, last, []int{5}, nil)
}

func TestPaginateAfter_ItemInseridoAntesDoCursorNaoRepete(t *testing.T) {
	next := PaginateAfter([]int{0, 1, 2, 3}, CursorPageRequest[int]{After: ptr(2), PageSize: 2}, key, cmp.Compare[int])

	assertPage(t, next, []int{3}, nil)
}

func TestMapCursorPage_ConverteItensEMantemCursor(t *testing.T) {
	page := CursorPage[int, int]{Items: []int{1, 2}, NextCursor: ptr(2)}

	assertPage(t, MapCursorPage(page, strconv.Itoa), []string{"1", "2"}, ptr(2))
}
