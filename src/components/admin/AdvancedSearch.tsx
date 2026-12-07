import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command';
import {
  Search,
  Building2,
  MapPin,
  Home,
  Users,
  X,
  Filter,
  ExternalLink,
  User,
  Mail,
  Phone,
  CreditCard,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

import { Estate } from './EstateManager';
import { Street } from './StreetManager';
import { HousingNumber } from './HousingManager';

interface Customer {
  id: string;
  full_name: string;
  email: string | null;
  whatsapp_number: string | null;
  mobile_number: string | null;
  unique_id: number;
  housing_number_id: string;
  paystack_dva_account_number: string | null;
  paystack_dva_bank_name: string | null;
  paystack_dva_account_name: string | null;
}

interface SearchResult {
  type: 'estate' | 'street' | 'housing' | 'customer';
  id: string;
  title: string;
  subtitle: string;
  metadata?: Record<string, string>;
  icon: typeof Building2;
}

interface AdvancedSearchProps {
  onSelectEstate?: (estate: Estate) => void;
  onSelectStreet?: (street: Street) => void;
  onSelectHousing?: (housing: HousingNumber) => void;
  onSelectCustomer?: (customer: Customer) => void;
  prefetchedEstates?: Estate[];
  prefetchedStreets?: Street[];
  prefetchedHousing?: HousingNumber[];
  prefetchedCustomers?: Customer[];
}

const AdvancedSearch = ({
  onSelectEstate,
  onSelectStreet,
  onSelectHousing,
  onSelectCustomer,
  prefetchedEstates,
  prefetchedStreets,
  prefetchedHousing,
  prefetchedCustomers,
}: AdvancedSearchProps) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<'all' | 'estate' | 'street' | 'housing' | 'customer'>('all');
  
  const [estates, setEstates] = useState<Estate[]>([]);
  const [streets, setStreets] = useState<Street[]>([]);
  const [housing, setHousing] = useState<HousingNumber[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(false);

  // Use prefetched data when available
  useEffect(() => {
    if (prefetchedEstates) setEstates(prefetchedEstates);
    if (prefetchedStreets) setStreets(prefetchedStreets);
    if (prefetchedHousing) setHousing(prefetchedHousing);
    if (prefetchedCustomers) setCustomers(prefetchedCustomers as Customer[]);
  }, [prefetchedEstates, prefetchedStreets, prefetchedHousing, prefetchedCustomers]);

  useEffect(() => {
    if (open && !prefetchedEstates) {
      fetchData();
    }
  }, [open, prefetchedEstates]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [estatesRes, streetsRes, housingRes, customersRes] = await Promise.all([
        supabase.from('estates').select('*').order('name'),
        supabase.from('streets').select('*').order('name'),
        supabase.from('housing_numbers').select('*').order('number'),
        supabase.from('customers').select('*').order('full_name'),
      ]);

      if (estatesRes.data) setEstates(estatesRes.data);
      if (streetsRes.data) setStreets(streetsRes.data);
      if (housingRes.data) setHousing(housingRes.data as HousingNumber[]);
      if (customersRes.data) setCustomers(customersRes.data as Customer[]);
    } catch (error) {
      console.error('Error fetching search data:', error);
    } finally {
      setLoading(false);
    }
  };

  const getEstateName = (estateId: string) => {
    return estates.find(e => e.id === estateId)?.name || 'Unknown Estate';
  };

  const getStreetName = (streetId: string) => {
    return streets.find(s => s.id === streetId)?.name || 'Unknown Street';
  };

  const getStreetEstateId = (streetId: string) => {
    return streets.find(s => s.id === streetId)?.estate_id || '';
  };

  const getHousingInfo = (housingId: string) => {
    const h = housing.find(h => h.id === housingId);
    if (!h) return { number: 'Unknown', street: 'Unknown', estate: 'Unknown' };
    const street = streets.find(s => s.id === h.street_id);
    const estate = street ? estates.find(e => e.id === street.estate_id) : null;
    return {
      number: h.number,
      street: street?.name || 'Unknown',
      estate: estate?.name || 'Unknown',
    };
  };

  const searchResults = useMemo<SearchResult[]>(() => {
    if (!search.trim()) return [];
    
    const query = search.toLowerCase();
    const results: SearchResult[] = [];

    // Search estates
    if (activeFilter === 'all' || activeFilter === 'estate') {
      estates
        .filter(e => e.name.toLowerCase().includes(query))
        .forEach(e => {
          results.push({
            type: 'estate',
            id: e.id,
            title: e.name,
            subtitle: 'Estate',
            icon: Building2,
          });
        });
    }

    // Search streets
    if (activeFilter === 'all' || activeFilter === 'street') {
      streets
        .filter(s => s.name.toLowerCase().includes(query))
        .forEach(s => {
          results.push({
            type: 'street',
            id: s.id,
            title: s.name,
            subtitle: `Street in ${getEstateName(s.estate_id)}`,
            icon: MapPin,
          });
        });
    }

    // Search housing
    if (activeFilter === 'all' || activeFilter === 'housing') {
      housing
        .filter(h => 
          h.number.toLowerCase().includes(query) ||
          h.housing_type.toLowerCase().includes(query) ||
          h.housing_subtype.toLowerCase().includes(query)
        )
        .forEach(h => {
          const street = streets.find(s => s.id === h.street_id);
          const estateName = street ? getEstateName(street.estate_id) : 'Unknown';
          results.push({
            type: 'housing',
            id: h.id,
            title: `#${h.number} - ${h.housing_subtype}`,
            subtitle: `${street?.name || 'Unknown'}, ${estateName}`,
            metadata: {
              type: h.housing_type,
              subtype: h.housing_subtype,
              units: h.bedroom_units?.toString() || '-',
            },
            icon: Home,
          });
        });
    }

    // Search customers
    if (activeFilter === 'all' || activeFilter === 'customer') {
      customers
        .filter(c => 
          c.full_name.toLowerCase().includes(query) ||
          c.email?.toLowerCase().includes(query) ||
          c.whatsapp_number?.includes(query) ||
          c.mobile_number?.includes(query) ||
          c.unique_id.toString().includes(query) ||
          c.paystack_dva_account_number?.includes(query)
        )
        .forEach(c => {
          const housingInfo = getHousingInfo(c.housing_number_id);
          results.push({
            type: 'customer',
            id: c.id,
            title: c.full_name,
            subtitle: `${c.unique_id.toString().padStart(5, '0')} - ${housingInfo.number}, ${housingInfo.street}`,
            metadata: {
              email: c.email || '-',
              phone: c.mobile_number || c.whatsapp_number || '-',
              dva: c.paystack_dva_account_number || '-',
            },
            icon: Users,
          });
        });
    }

    return results.slice(0, 50); // Limit results
  }, [search, activeFilter, estates, streets, housing, customers]);

  const handleSelect = (result: SearchResult) => {
    switch (result.type) {
      case 'estate':
        const estate = estates.find(e => e.id === result.id);
        if (estate && onSelectEstate) onSelectEstate(estate);
        break;
      case 'street':
        const street = streets.find(s => s.id === result.id);
        if (street && onSelectStreet) onSelectStreet(street);
        break;
      case 'housing':
        const h = housing.find(h => h.id === result.id);
        if (h && onSelectHousing) onSelectHousing(h);
        break;
      case 'customer':
        const customer = customers.find(c => c.id === result.id);
        if (customer && onSelectCustomer) onSelectCustomer(customer);
        break;
    }
    setOpen(false);
    setSearch('');
  };

  const getResultIcon = (type: string) => {
    switch (type) {
      case 'estate': return Building2;
      case 'street': return MapPin;
      case 'housing': return Home;
      case 'customer': return Users;
      default: return Search;
    }
  };

  const getResultColor = (type: string) => {
    switch (type) {
      case 'estate': return 'text-primary bg-primary/10';
      case 'street': return 'text-accent bg-accent/10';
      case 'housing': return 'text-secondary bg-secondary/10';
      case 'customer': return 'text-warning bg-warning/10';
      default: return 'text-muted-foreground bg-muted';
    }
  };

  const [detailDialogOpen, setDetailDialogOpen] = useState(false);
  const [selectedResult, setSelectedResult] = useState<SearchResult | null>(null);

  type EstateDetails = {
    type: 'estate';
    data: Estate;
    stats: { streets: number; housing: number; customers: number };
  };
  type StreetDetails = {
    type: 'street';
    data: Street;
    estate: Estate | undefined;
    stats: { housing: number; customers: number };
  };
  type HousingDetails = {
    type: 'housing';
    data: HousingNumber;
    street: Street | undefined;
    estate: Estate | null | undefined;
    customers: Customer[];
  };
  type CustomerDetails = {
    type: 'customer';
    data: Customer;
    housing: HousingNumber | undefined;
    street: Street | null | undefined;
    estate: Estate | null | undefined;
  };
  type DetailsResult = EstateDetails | StreetDetails | HousingDetails | CustomerDetails | null;

  const getFullDetails = (result: SearchResult): DetailsResult => {
    switch (result.type) {
      case 'estate':
        const estate = estates.find(e => e.id === result.id);
        if (!estate) return null;
        const estateStreets = streets.filter(s => s.estate_id === estate.id);
        const estateHousing = housing.filter(h => estateStreets.some(s => s.id === h.street_id));
        const estateCustomers = customers.filter(c => estateHousing.some(h => h.id === c.housing_number_id));
        return {
          type: 'estate',
          data: estate,
          stats: { streets: estateStreets.length, housing: estateHousing.length, customers: estateCustomers.length }
        };
      case 'street':
        const street = streets.find(s => s.id === result.id);
        if (!street) return null;
        const streetEstate = estates.find(e => e.id === street.estate_id);
        const streetHousing = housing.filter(h => h.street_id === street.id);
        const streetCustomers = customers.filter(c => streetHousing.some(h => h.id === c.housing_number_id));
        return {
          type: 'street',
          data: street,
          estate: streetEstate,
          stats: { housing: streetHousing.length, customers: streetCustomers.length }
        };
      case 'housing':
        const h = housing.find(h => h.id === result.id);
        if (!h) return null;
        const hStreet = streets.find(s => s.id === h.street_id);
        const hEstate = hStreet ? estates.find(e => e.id === hStreet.estate_id) : null;
        const hCustomers = customers.filter(c => c.housing_number_id === h.id);
        return {
          type: 'housing',
          data: h,
          street: hStreet,
          estate: hEstate,
          customers: hCustomers
        };
      case 'customer':
        const customer = customers.find(c => c.id === result.id);
        if (!customer) return null;
        const cHousing = housing.find(h => h.id === customer.housing_number_id);
        const cStreet = cHousing ? streets.find(s => s.id === cHousing.street_id) : null;
        const cEstate = cStreet ? estates.find(e => e.id === cStreet.estate_id) : null;
        return {
          type: 'customer',
          data: customer,
          housing: cHousing,
          street: cStreet,
          estate: cEstate
        };
      default:
        return null;
    }
  };

  const handleViewDetails = (result: SearchResult) => {
    setSelectedResult(result);
    setDetailDialogOpen(true);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button 
            variant="outline" 
            className="gap-2 bg-card border-border hover:bg-muted text-foreground"
          >
            <Search className="h-4 w-4" />
            <span className="hidden sm:inline">Search</span>
            <kbd className="hidden sm:inline-flex pointer-events-none h-5 select-none items-center gap-1 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground">
              <span className="text-xs">⌘</span>K
            </kbd>
          </Button>
        </DialogTrigger>
        <DialogContent className="max-w-2xl p-0 bg-card border-border">
          <DialogHeader className="p-4 pb-0">
            <DialogTitle className="flex items-center gap-2 text-foreground">
              <Search className="h-5 w-5 text-primary" />
              Advanced Search
            </DialogTitle>
          </DialogHeader>
          
          <div className="p-4">
            {/* Search Input */}
            <div className="relative mb-4">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search estates, streets, housing, or customers..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-10 pr-10 h-12 bg-background border-border text-foreground text-lg placeholder:text-muted-foreground"
                autoFocus
              />
              {search && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="absolute right-2 top-1/2 transform -translate-y-1/2 h-8 w-8"
                  onClick={() => setSearch('')}
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>

            {/* Filter Tabs */}
            <div className="flex gap-2 mb-4 flex-wrap">
              {[
                { value: 'all', label: 'All', icon: Search },
                { value: 'estate', label: 'Estates', icon: Building2 },
                { value: 'street', label: 'Streets', icon: MapPin },
                { value: 'housing', label: 'Housing', icon: Home },
                { value: 'customer', label: 'Customers', icon: Users },
              ].map((filter) => (
                <Button
                  key={filter.value}
                  variant={activeFilter === filter.value ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setActiveFilter(filter.value as any)}
                  className={`gap-1.5 ${activeFilter === filter.value ? 'bg-primary text-primary-foreground' : 'bg-background border-border text-foreground hover:bg-muted'}`}
                >
                  <filter.icon className="h-3.5 w-3.5" />
                  {filter.label}
                </Button>
              ))}
            </div>

            {/* Results */}
            <ScrollArea className="h-[400px]">
              <AnimatePresence mode="popLayout">
                {loading ? (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="flex items-center justify-center py-12"
                  >
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
                  </motion.div>
                ) : searchResults.length === 0 ? (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="text-center py-12 text-muted-foreground"
                  >
                    {search ? (
                      <>
                        <Search className="h-12 w-12 mx-auto mb-3 opacity-30" />
                        <p>No results found for "{search}"</p>
                        <p className="text-sm mt-1">Try a different search term</p>
                      </>
                    ) : (
                      <>
                        <Search className="h-12 w-12 mx-auto mb-3 opacity-30" />
                        <p>Start typing to search</p>
                        <p className="text-sm mt-1">Search across estates, streets, housing, and customers</p>
                      </>
                    )}
                  </motion.div>
                ) : (
                  <div className="space-y-2">
                    {searchResults.map((result, index) => {
                      const Icon = getResultIcon(result.type);
                      const colorClass = getResultColor(result.type);
                      
                      return (
                        <motion.div
                          key={`${result.type}-${result.id}`}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -10 }}
                          transition={{ delay: index * 0.03 }}
                          onClick={() => handleViewDetails(result)}
                          className="flex items-center gap-3 p-3 rounded-lg bg-background border border-border hover:bg-muted hover:border-primary/30 cursor-pointer transition-all group"
                        >
                          <div className={`h-10 w-10 rounded-lg flex items-center justify-center ${colorClass}`}>
                            <Icon className="h-5 w-5" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="font-medium truncate text-foreground">{result.title}</p>
                              <Badge variant="outline" className="text-xs capitalize border-border text-muted-foreground">
                                {result.type}
                              </Badge>
                            </div>
                            <p className="text-sm text-muted-foreground truncate">{result.subtitle}</p>
                            {result.metadata && result.type === 'customer' && (
                              <div className="flex gap-3 mt-1 text-xs text-muted-foreground">
                                {result.metadata.email !== '-' && (
                                  <span className="flex items-center gap-1">
                                    <Mail className="h-3 w-3" />
                                    {result.metadata.email}
                                  </span>
                                )}
                                {result.metadata.phone !== '-' && (
                                  <span className="flex items-center gap-1">
                                    <Phone className="h-3 w-3" />
                                    {result.metadata.phone}
                                  </span>
                                )}
                                {result.metadata.dva !== '-' && (
                                  <span className="flex items-center gap-1">
                                    <CreditCard className="h-3 w-3" />
                                    {result.metadata.dva}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                          <ExternalLink className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                        </motion.div>
                      );
                    })}
                  </div>
                )}
              </AnimatePresence>
            </ScrollArea>

            {/* Stats */}
            {!loading && (
              <div className="mt-4 pt-4 border-t border-border flex justify-between text-xs text-muted-foreground">
                <span>
                  {searchResults.length} result{searchResults.length !== 1 ? 's' : ''}
                  {search && ` for "${search}"`}
                </span>
                <span>
                  {estates.length} estates • {streets.length} streets • {housing.length} housing • {customers.length} customers
                </span>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Detail Dialog */}
      <Dialog open={detailDialogOpen} onOpenChange={setDetailDialogOpen}>
        <DialogContent className="bg-card border-border max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-foreground">
              {selectedResult && (
                <>
                  {(() => {
                    const Icon = getResultIcon(selectedResult.type);
                    return <Icon className="h-5 w-5 text-primary" />;
                  })()}
                  {selectedResult.title}
                </>
              )}
            </DialogTitle>
          </DialogHeader>
          
          {selectedResult && (() => {
            const details = getFullDetails(selectedResult);
            if (!details) return <p className="text-muted-foreground">Details not found</p>;

            switch (details.type) {
              case 'estate':
                return (
                  <div className="space-y-4">
                    <div className="p-4 rounded-lg bg-background border border-border">
                      <h4 className="font-semibold text-foreground mb-2">Estate Information</h4>
                      <div className="space-y-2 text-sm">
                        <div className="flex justify-between"><span className="text-muted-foreground">Name:</span><span className="text-foreground font-medium">{details.data.name}</span></div>
                        <div className="flex justify-between"><span className="text-muted-foreground">Streets:</span><span className="text-foreground">{details.stats.streets}</span></div>
                        <div className="flex justify-between"><span className="text-muted-foreground">Housing Units:</span><span className="text-foreground">{details.stats.housing}</span></div>
                        <div className="flex justify-between"><span className="text-muted-foreground">Customers:</span><span className="text-foreground">{details.stats.customers}</span></div>
                      </div>
                    </div>
                    <Button onClick={() => { onSelectEstate?.(details.data); setDetailDialogOpen(false); setOpen(false); }} className="w-full">
                      Select Estate
                    </Button>
                  </div>
                );
              case 'street':
                return (
                  <div className="space-y-4">
                    <div className="p-4 rounded-lg bg-background border border-border">
                      <h4 className="font-semibold text-foreground mb-2">Street Information</h4>
                      <div className="space-y-2 text-sm">
                        <div className="flex justify-between"><span className="text-muted-foreground">Name:</span><span className="text-foreground font-medium">{details.data.name}</span></div>
                        <div className="flex justify-between"><span className="text-muted-foreground">Estate:</span><span className="text-foreground">{details.estate?.name || 'Unknown'}</span></div>
                        <div className="flex justify-between"><span className="text-muted-foreground">Housing Units:</span><span className="text-foreground">{details.stats.housing}</span></div>
                        <div className="flex justify-between"><span className="text-muted-foreground">Customers:</span><span className="text-foreground">{details.stats.customers}</span></div>
                      </div>
                    </div>
                    <Button onClick={() => { onSelectStreet?.(details.data); setDetailDialogOpen(false); setOpen(false); }} className="w-full">
                      Select Street
                    </Button>
                  </div>
                );
              case 'housing':
                return (
                  <div className="space-y-4">
                    <div className="p-4 rounded-lg bg-background border border-border">
                      <h4 className="font-semibold text-foreground mb-2">Housing Information</h4>
                      <div className="space-y-2 text-sm">
                        <div className="flex justify-between"><span className="text-muted-foreground">Number:</span><span className="text-foreground font-medium">#{details.data.number}</span></div>
                        <div className="flex justify-between"><span className="text-muted-foreground">Type:</span><span className="text-foreground">{details.data.housing_type}</span></div>
                        <div className="flex justify-between"><span className="text-muted-foreground">Subtype:</span><span className="text-foreground">{details.data.housing_subtype}</span></div>
                        {details.data.bedroom_units && <div className="flex justify-between"><span className="text-muted-foreground">Bedrooms:</span><span className="text-foreground">{details.data.bedroom_units}</span></div>}
                        <div className="flex justify-between"><span className="text-muted-foreground">Street:</span><span className="text-foreground">{details.street?.name || 'Unknown'}</span></div>
                        <div className="flex justify-between"><span className="text-muted-foreground">Estate:</span><span className="text-foreground">{details.estate?.name || 'Unknown'}</span></div>
                        <div className="flex justify-between"><span className="text-muted-foreground">Customers:</span><span className="text-foreground">{details.customers.length}</span></div>
                      </div>
                    </div>
                    {details.customers.length > 0 && (
                      <div className="p-4 rounded-lg bg-background border border-border">
                        <h4 className="font-semibold text-foreground mb-2">Customers at this address</h4>
                        <div className="space-y-2">
                          {details.customers.map((c: any) => (
                            <div key={c.id} className="flex items-center justify-between text-sm p-2 rounded bg-muted/50">
                              <span className="text-foreground">{c.full_name}</span>
                              <Badge variant="outline" className="text-xs">ID: {c.unique_id}</Badge>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    <Button onClick={() => { onSelectHousing?.(details.data); setDetailDialogOpen(false); setOpen(false); }} className="w-full">
                      Select Housing
                    </Button>
                  </div>
                );
              case 'customer':
                return (
                  <div className="space-y-4">
                    <div className="p-4 rounded-lg bg-background border border-border">
                      <h4 className="font-semibold text-foreground mb-2">Customer Information</h4>
                      <div className="space-y-2 text-sm">
                        <div className="flex justify-between"><span className="text-muted-foreground">Name:</span><span className="text-foreground font-medium">{details.data.full_name}</span></div>
                        <div className="flex justify-between"><span className="text-muted-foreground">Customer ID:</span><span className="text-foreground font-mono">{details.data.unique_id.toString().padStart(5, '0')}</span></div>
                        {details.data.email && <div className="flex justify-between"><span className="text-muted-foreground">Email:</span><span className="text-foreground">{details.data.email}</span></div>}
                        {details.data.mobile_number && <div className="flex justify-between"><span className="text-muted-foreground">Mobile:</span><span className="text-foreground">{details.data.mobile_number}</span></div>}
                        {details.data.whatsapp_number && <div className="flex justify-between"><span className="text-muted-foreground">WhatsApp:</span><span className="text-foreground">{details.data.whatsapp_number}</span></div>}
                      </div>
                    </div>
                    <div className="p-4 rounded-lg bg-background border border-border">
                      <h4 className="font-semibold text-foreground mb-2">Address</h4>
                      <div className="space-y-2 text-sm">
                        <div className="flex justify-between"><span className="text-muted-foreground">Housing:</span><span className="text-foreground">#{details.housing?.number} ({details.housing?.housing_subtype})</span></div>
                        <div className="flex justify-between"><span className="text-muted-foreground">Street:</span><span className="text-foreground">{details.street?.name || 'Unknown'}</span></div>
                        <div className="flex justify-between"><span className="text-muted-foreground">Estate:</span><span className="text-foreground">{details.estate?.name || 'Unknown'}</span></div>
                      </div>
                    </div>
                    {details.data.paystack_dva_account_number && (
                      <div className="p-4 rounded-lg bg-accent/10 border border-accent/30">
                        <h4 className="font-semibold text-accent mb-2 flex items-center gap-2">
                          <CreditCard className="h-4 w-4" />
                          Virtual Account
                        </h4>
                        <div className="space-y-2 text-sm">
                          <div className="flex justify-between"><span className="text-muted-foreground">Account Number:</span><span className="text-foreground font-mono font-bold">{details.data.paystack_dva_account_number}</span></div>
                          <div className="flex justify-between"><span className="text-muted-foreground">Bank:</span><span className="text-foreground">{details.data.paystack_dva_bank_name}</span></div>
                          <div className="flex justify-between"><span className="text-muted-foreground">Account Name:</span><span className="text-foreground">{details.data.paystack_dva_account_name}</span></div>
                        </div>
                      </div>
                    )}
                    <Button onClick={() => { onSelectCustomer?.(details.data); setDetailDialogOpen(false); setOpen(false); }} className="w-full">
                      Select Customer
                    </Button>
                  </div>
                );
              default:
                return null;
            }
          })()}
        </DialogContent>
      </Dialog>
    </>
  );
};

export default AdvancedSearch;
