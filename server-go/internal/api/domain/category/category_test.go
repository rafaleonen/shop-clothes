package category

import (
	"errors"
	"testing"
)

func ptr(s string) *string { return &s }

func makeCategory(t *testing.T, id string, parentID *string) *Category {
	t.Helper()
	name, err := NewName("Camisetas")
	if err != nil {
		t.Fatal(err)
	}
	slug, err := NewSlug("camisetas")
	if err != nil {
		t.Fatal(err)
	}
	return New(id, Props{Name: name, Slug: slug, ParentID: parentID})
}

func TestNew_CreatesWithGivenData(t *testing.T) {
	c := makeCategory(t, "category-1", ptr("category-root"))

	if c.ID() != "category-1" || c.Name().String() != "Camisetas" || c.Slug().String() != "camisetas" {
		t.Errorf("unexpected category: %s %s %s", c.ID(), c.Name(), c.Slug())
	}
	if p := c.ParentID(); p == nil || *p != "category-root" {
		t.Errorf("ParentID = %v, want category-root", p)
	}
	if c.IsRoot() {
		t.Error("should not be root")
	}
}

func TestNew_IsRootWhenParentIDIsNil(t *testing.T) {
	if !makeCategory(t, "category-1", nil).IsRoot() {
		t.Error("should be root")
	}
}

func TestParentID_DoesNotExposeInternalState(t *testing.T) {
	parent := ptr("category-root")
	c := makeCategory(t, "category-1", parent)

	*parent = "changed-outside"
	*c.ParentID() = "changed-through-getter"

	if *c.ParentID() != "category-root" {
		t.Errorf("ParentID = %s, want category-root", *c.ParentID())
	}
}

func TestRenameAndChangeSlug(t *testing.T) {
	c := makeCategory(t, "category-1", nil)
	name, _ := NewName("Camisetas Básicas")
	slug, _ := NewSlug("camisetas-basicas")

	c.Rename(name)
	c.ChangeSlug(slug)

	if c.Name() != name || c.Slug() != slug {
		t.Errorf("name/slug = %s/%s", c.Name(), c.Slug())
	}
}

func TestMoveTo(t *testing.T) {
	t.Run("moves into another category", func(t *testing.T) {
		c := makeCategory(t, "category-1", nil)
		if err := c.MoveTo(ptr("category-clothing")); err != nil {
			t.Fatal(err)
		}
		if c.IsRoot() || *c.ParentID() != "category-clothing" {
			t.Errorf("ParentID = %v", c.ParentID())
		}
	})

	t.Run("moves to root with nil", func(t *testing.T) {
		c := makeCategory(t, "category-1", ptr("category-clothing"))
		if err := c.MoveTo(nil); err != nil {
			t.Fatal(err)
		}
		if !c.IsRoot() {
			t.Error("should be root")
		}
	})

	t.Run("does not allow the category to be its own parent", func(t *testing.T) {
		c := makeCategory(t, "category-1", nil)

		err := c.MoveTo(ptr("category-1"))

		if !errors.Is(err, ErrInvalidParent) {
			t.Errorf("err = %v, want ErrInvalidParent", err)
		}
		if !c.IsRoot() {
			t.Error("the category should not have changed")
		}
	})
}

func TestNewInUseError(t *testing.T) {
	err := error(NewInUseError("category-1", InUseByChildren))

	var inUse *InUseError
	if !errors.As(err, &inUse) || inUse.Reason != InUseByChildren {
		t.Errorf("errors.As failed: %v", err)
	}
	if !errors.Is(err, ErrInUse) {
		t.Error("errors.Is should match ErrInUse")
	}
}
