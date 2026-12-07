import { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tag, Building2, MapPin } from 'lucide-react';
import { Customer } from './CustomerManager';

interface CustomPricingReportProps {
  customers: Customer[];
  housingNumbers: { id: string; number: string; street_id: string; housing_type: string; housing_subtype: string }[];
  streets: { id: string; name: string; estate_id: string }[];
  estates: { id: string; name: string }[];
}

interface CustomPricedSpace {
  customer: Customer;
  spaceIndex: number;
  category: string;
  property_type: string;
  units_occupied: number;
  custom_price: number;
  streetName: string;
  estateName: string;
  housingNumber: string;
}

const currency = (n: number) => `₦${n.toLocaleString()}`;

const CustomPricingReport = ({ customers, housingNumbers, streets, estates }: CustomPricingReportProps) => {
  const customPricedSpaces = useMemo(() => {
    const results: CustomPricedSpace[] = [];

    for (const customer of customers) {
      let spaces = customer.property_spaces;
      if (typeof spaces === 'string') {
        try { spaces = JSON.parse(spaces as any); } catch { spaces = []; }
      }
      if (!Array.isArray(spaces)) continue;

      const housing = housingNumbers.find(h => h.id === customer.housing_number_id);
      const street = housing ? streets.find(s => s.id === housing.street_id) : null;
      const estate = street ? estates.find(e => e.id === street.estate_id) : null;

      spaces.forEach((space: any, idx: number) => {
        if (space.custom_price != null && Number(space.custom_price) > 0) {
          results.push({
            customer,
            spaceIndex: idx,
            category: space.category || 'N/A',
            property_type: space.property_type || space.space_name || 'N/A',
            units_occupied: space.units_occupied || 1,
            custom_price: Number(space.custom_price),
            streetName: street?.name || 'Unknown',
            estateName: estate?.name || 'Unknown',
            housingNumber: housing?.number || 'N/A',
          });
        }
      });
    }

    return results;
  }, [customers, housingNumbers, streets, estates]);

  const grouped = useMemo(() => {
    const map = new Map<string, Map<string, CustomPricedSpace[]>>();
    for (const item of customPricedSpaces) {
      if (!map.has(item.estateName)) map.set(item.estateName, new Map());
      const estateMap = map.get(item.estateName)!;
      if (!estateMap.has(item.streetName)) estateMap.set(item.streetName, []);
      estateMap.get(item.streetName)!.push(item);
    }
    return map;
  }, [customPricedSpaces]);

  if (customPricedSpaces.length === 0) return null;

  return (
    <Card className="glass border-border/50">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 font-display text-base">
          <Tag className="h-5 w-5 text-orange-500" />
          Custom Pricing Customers
          <Badge className="bg-orange-500/20 text-orange-500 border border-orange-500/30 text-[10px] px-1.5 py-0">
            {customPricedSpaces.length} space{customPricedSpaces.length !== 1 ? 's' : ''}
          </Badge>
        </CardTitle>
        <CardDescription className="text-xs">
          Customers with custom pricing overrides, grouped by estate and street
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4 max-h-[500px] overflow-y-auto">
          {Array.from(grouped.entries()).map(([estateName, streetMap]) => (
            <div key={estateName}>
              <div className="flex items-center gap-1.5 mb-2">
                <Building2 className="h-4 w-4 text-primary" />
                <span className="text-sm font-semibold text-foreground">{estateName} estate</span>
              </div>
              {Array.from(streetMap.entries()).map(([streetName, items]) => (
                <div key={streetName} className="ml-4 mb-3">
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <MapPin className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="text-xs font-medium text-muted-foreground">{streetName} Street</span>
                  </div>
                  <div className="space-y-1.5 ml-4">
                    {items.map((item, idx) => (
                      <div
                        key={`${item.customer.id}-${item.spaceIndex}-${idx}`}
                        className="flex items-center justify-between p-2.5 rounded-lg bg-muted/30 border border-border/50 text-sm"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge variant="outline" className="text-[10px] font-mono bg-primary/10 text-primary border-primary/30">
                              {item.customer.unique_id}
                            </Badge>
                            <span className="font-medium text-xs truncate">{item.customer.full_name}</span>
                            <span className="text-[10px] text-muted-foreground">No. {item.housingNumber}</span>
                          </div>
                          <div className="flex items-center gap-2 mt-1 flex-wrap">
                            <Badge className={`text-[10px] px-1.5 py-0 border ${
                              item.category === 'Residential' ? 'bg-blue-500/20 text-blue-400 border-blue-500/30' :
                              item.category === 'Commercial' ? 'bg-amber-500/20 text-amber-400 border-amber-500/30' :
                              'bg-purple-500/20 text-purple-400 border-purple-500/30'
                            }`}>
                              {item.category}
                            </Badge>
                            <span className="text-xs text-muted-foreground">{item.property_type}</span>
                            <span className="text-[10px] text-muted-foreground">× {item.units_occupied} unit(s)</span>
                          </div>
                        </div>
                        <div className="text-right shrink-0 ml-3">
                          <p className="text-sm font-bold text-orange-500">{currency(item.custom_price)}</p>
                          <p className="text-[10px] text-muted-foreground">per unit/month</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
};

export default CustomPricingReport;
