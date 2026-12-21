import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { recipeFoodResolver } from './recipeFoods'
import { useFoods } from './useFoods'
import { fetchRecipe, fetchRecipes, RECIPES_QUERY_KEY, type Recipe } from './recipeApi'
import { PHOTOS_QUERY_KEY } from './useRecipePhoto'
import { MEALS_QUERY_KEY } from './mealApi'

// Shared recipes keep their original link. Only the displayed food ID follows the selected child.
function useRecipeForChild() {
  const { data: foods } = useFoods()
  return useMemo(() => {
    const resolve = recipeFoodResolver(foods ?? [])
    return (recipe: Recipe): Recipe => ({
      ...recipe,
      ingredients: recipe.ingredients.map((ingredient) => ({
        ...ingredient,
        foodId: foods
          ? (resolve(ingredient.foodId, ingredient.linkedFoodName)?.id ?? null)
          : ingredient.foodId,
      })),
    })
  }, [foods])
}
export function useRecipes() {
  const forChild = useRecipeForChild()
  return useQuery({
    queryKey: RECIPES_QUERY_KEY,
    queryFn: ({ signal }) => fetchRecipes(signal),
    select: (recipes) => recipes.map(forChild),
  })
}
export function useRecipe(id?: string, forEditing = false) {
  const forChild = useRecipeForChild()
  return useQuery({
    queryKey: [...RECIPES_QUERY_KEY, id],
    queryFn: () => fetchRecipe(id!),
    enabled: !!id,
    select: (recipe) => (recipe && !forEditing ? forChild(recipe) : recipe),
  })
}
export function useInvalidateRecipes() {
  const client = useQueryClient()
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: RECIPES_QUERY_KEY }),
      client.invalidateQueries({ queryKey: PHOTOS_QUERY_KEY }),
      client.invalidateQueries({ queryKey: MEALS_QUERY_KEY }),
    ])
  }
}
